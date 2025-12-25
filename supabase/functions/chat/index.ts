import "https://deno.land/x/xhr@0.1.0/mod.ts";
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.76.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const { messages } = await req.json();
    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    
    if (!LOVABLE_API_KEY) {
      throw new Error("LOVABLE_API_KEY is not configured");
    }

    // Extract user ID from JWT token
    const authHeader = req.headers.get("authorization");
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: "Authorization header required" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Create Supabase client with service role to bypass RLS for rate limiting
    const supabase = createClient(SUPABASE_URL!, SUPABASE_SERVICE_ROLE_KEY!);
    
    // Verify the JWT and get user
    const token = authHeader.replace("Bearer ", "");
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);
    
    if (authError || !user) {
      console.error("Auth error:", authError);
      return new Response(
        JSON.stringify({ error: "Invalid or expired token" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log("Authenticated user:", user.id);

    // Check rate limit
    const { data: rateLimitData, error: rateLimitError } = await supabase
      .rpc("check_rate_limit", {
        _user_id: user.id,
        _endpoint: "chat",
        _window_minutes: 60
      });

    if (rateLimitError) {
      console.error("Rate limit check error:", rateLimitError);
      throw new Error("Failed to check rate limit");
    }

    const rateLimit = rateLimitData?.[0];
    console.log("Rate limit check:", rateLimit);

    if (rateLimit && !rateLimit.is_allowed) {
      const retryAfter = 60; // minutes until window resets
      return new Response(
        JSON.stringify({ 
          error: `Rate limit exceeded. You've used ${rateLimit.current_count}/${rateLimit.max_allowed} requests this hour. ${rateLimit.tier === 'free' ? 'Upgrade to premium for 100 requests/hour.' : ''}`,
          current_count: rateLimit.current_count,
          max_allowed: rateLimit.max_allowed,
          tier: rateLimit.tier
        }),
        { 
          status: 429, 
          headers: { 
            ...corsHeaders, 
            "Content-Type": "application/json",
            "Retry-After": String(retryAfter * 60)
          } 
        }
      );
    }

    // Record this API usage
    const { error: recordError } = await supabase
      .rpc("record_api_usage", {
        _user_id: user.id,
        _endpoint: "chat"
      });

    if (recordError) {
      console.error("Failed to record API usage:", recordError);
      // Don't fail the request, just log
    }

    console.log("Received chat request with", messages.length, "messages");

    // Detect if user wants image generation
    const lastMessage = messages[messages.length - 1];
    const isImageRequest = lastMessage?.content?.toLowerCase().match(/\b(draw|sketch|paint|create|generate|make|show me).*\b(picture|image|drawing|illustration|art|photo|painting)\b/i);
    
    const model = isImageRequest ? "google/gemini-2.5-flash-image-preview" : "google/gemini-2.5-flash";
    const systemPrompt = isImageRequest 
      ? "You are a helpful AI assistant with image generation capabilities. When users ask you to create images, generate them and provide a brief description. For other tasks, provide helpful text responses."
      : "You are a helpful, friendly AI assistant. You provide clear, concise, and accurate responses. You're knowledgeable about a wide range of topics including programming, which you can explain with code examples. You always aim to be helpful while being conversational and engaging.";

    const requestBody: any = {
      model,
      messages: [
        { 
          role: "system", 
          content: systemPrompt
        },
        ...messages,
      ],
      stream: true,
    };

    if (isImageRequest) {
      requestBody.modalities = ["image", "text"];
    }

    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(requestBody),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error("AI Gateway error:", response.status, errorText);
      
      if (response.status === 429) {
        return new Response(
          JSON.stringify({ error: "Rate limits exceeded. Please try again later." }),
          { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      
      if (response.status === 402) {
        return new Response(
          JSON.stringify({ error: "Payment required. Please add credits to your workspace." }),
          { status: 402, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      
      throw new Error(`AI Gateway error: ${response.status} ${errorText}`);
    }

    console.log("Streaming response from AI Gateway");

    // Add rate limit info to response headers
    const responseHeaders = {
      ...corsHeaders, 
      "Content-Type": "text/event-stream",
      "X-RateLimit-Limit": String(rateLimit?.max_allowed || 10),
      "X-RateLimit-Remaining": String((rateLimit?.max_allowed || 10) - (rateLimit?.current_count || 0) - 1),
      "X-RateLimit-Tier": rateLimit?.tier || "free"
    };

    return new Response(response.body, { headers: responseHeaders });
  } catch (error) {
    console.error("Chat error:", error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : "Unknown error" }),
      {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      }
    );
  }
});
