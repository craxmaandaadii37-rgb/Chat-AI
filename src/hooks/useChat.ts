import { useState, useEffect } from "react";
import { useToast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";

type Message = {
  role: "user" | "assistant";
  content: string;
  images?: string[];
};

export const useChat = () => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const { toast } = useToast();

  const CHAT_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/chat`;

  const createOrGetConversation = async () => {
    if (conversationId) return conversationId;

    // Get current user
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      console.error("User not authenticated");
      return null;
    }

    const { data, error } = await supabase
      .from("conversations")
      .insert({ user_id: user.id })
      .select()
      .single();

    if (error) {
      console.error("Error creating conversation:", error);
      return null;
    }

    setConversationId(data.id);
    return data.id;
  };

  const saveMessage = async (convId: string, role: "user" | "assistant", content: string) => {
    const { error } = await supabase
      .from("messages")
      .insert({ conversation_id: convId, role, content });

    if (error) {
      console.error("Error saving message:", error);
    }
  };

  const updateConversationTitle = async (convId: string, firstMessage: string) => {
    const title = firstMessage.slice(0, 50) + (firstMessage.length > 50 ? "..." : "");
    await supabase.from("conversations").update({ title }).eq("id", convId);
  };

  const loadConversation = async (convId: string) => {
    const { data, error } = await supabase
      .from("messages")
      .select("role, content")
      .eq("conversation_id", convId)
      .order("created_at");

    if (error) {
      console.error("Error loading conversation:", error);
      return;
    }

    setMessages((data || []) as Message[]);
    setConversationId(convId);
  };

  const startNewConversation = () => {
    setMessages([]);
    setConversationId(null);
  };

  const sendMessage = async (userMessage: string, messagesToSend?: Message[]) => {
    const newUserMessage: Message = { role: "user", content: userMessage };
    const messageContext = messagesToSend || [...messages, newUserMessage];
    
    if (!messagesToSend) {
      setMessages((prev) => [...prev, newUserMessage]);
    }
    setIsLoading(true);

    const convId = await createOrGetConversation();
    if (!convId) {
      toast({
        title: "Error",
        description: "Failed to create conversation",
        variant: "destructive",
      });
      setIsLoading(false);
      return;
    }

    if (!messagesToSend) {
      await saveMessage(convId, "user", userMessage);
      if (messages.length === 0) {
        await updateConversationTitle(convId, userMessage);
      }
    }

    let assistantContent = "";
    let assistantImages: string[] = [];

    try {
      // Get auth token
      const { data: { session } } = await supabase.auth.getSession();
      
      const response = await fetch(CHAT_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session?.access_token}`,
        },
        body: JSON.stringify({
          messages: messageContext,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        
        if (response.status === 429) {
          const tierInfo = errorData.tier === 'free' 
            ? " Upgrade to Premium for 100 requests/hour!"
            : "";
          toast({
            title: "Rate Limit Exceeded",
            description: `You've used ${errorData.current_count || 'all'}/${errorData.max_allowed || 10} requests this hour.${tierInfo}`,
            variant: "destructive",
          });
          setMessages((prev) => prev.slice(0, -1));
          setIsLoading(false);
          return;
        }
        
        if (response.status === 402) {
          toast({
            title: "Credits Required",
            description: "Please add credits to your workspace to continue.",
            variant: "destructive",
          });
          setMessages((prev) => prev.slice(0, -1));
          setIsLoading(false);
          return;
        }

        if (response.status === 401) {
          toast({
            title: "Authentication Required",
            description: "Please log in to continue chatting.",
            variant: "destructive",
          });
          setMessages((prev) => prev.slice(0, -1));
          setIsLoading(false);
          return;
        }

        throw new Error(errorData.error || "Failed to get response");
      }

      if (!response.body) {
        throw new Error("No response body");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      // Add placeholder for assistant message
      setMessages((prev) => [...prev, { role: "assistant", content: "", images: [] }]);

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        let newlineIndex: number;

        while ((newlineIndex = buffer.indexOf("\n")) !== -1) {
          let line = buffer.slice(0, newlineIndex);
          buffer = buffer.slice(newlineIndex + 1);

          if (line.endsWith("\r")) line = line.slice(0, -1);
          if (line.startsWith(":") || line.trim() === "") continue;
          if (!line.startsWith("data: ")) continue;

          const jsonStr = line.slice(6).trim();
          if (jsonStr === "[DONE]") break;

          try {
            const parsed = JSON.parse(jsonStr);
            const content = parsed.choices?.[0]?.delta?.content as string | undefined;
            const images = parsed.choices?.[0]?.message?.images;
            
            if (images && images.length > 0) {
              assistantImages = images.map((img: any) => img.image_url?.url).filter(Boolean);
            }
            
            if (content) {
              assistantContent += content;
              setMessages((prev) => {
                const newMessages = [...prev];
                const lastMessage = newMessages[newMessages.length - 1];
                if (lastMessage && lastMessage.role === "assistant") {
                  lastMessage.content = assistantContent;
                  lastMessage.images = assistantImages.length > 0 ? assistantImages : undefined;
                }
                return newMessages;
              });
            }
          } catch (e) {
            // Incomplete JSON, will be handled in next iteration
            buffer = line + "\n" + buffer;
            break;
          }
        }
      }

      // Process remaining buffer
      if (buffer.trim()) {
        for (let line of buffer.split("\n")) {
          if (!line.trim() || line.startsWith(":")) continue;
          if (!line.startsWith("data: ")) continue;
          
          const jsonStr = line.slice(6).trim();
          if (jsonStr === "[DONE]") continue;

          try {
            const parsed = JSON.parse(jsonStr);
            const content = parsed.choices?.[0]?.delta?.content as string | undefined;
            const images = parsed.choices?.[0]?.message?.images;
            
            if (images && images.length > 0) {
              assistantImages = images.map((img: any) => img.image_url?.url).filter(Boolean);
            }
            
            if (content) {
              assistantContent += content;
              setMessages((prev) => {
                const newMessages = [...prev];
                const lastMessage = newMessages[newMessages.length - 1];
                if (lastMessage && lastMessage.role === "assistant") {
                  lastMessage.content = assistantContent;
                  lastMessage.images = assistantImages.length > 0 ? assistantImages : undefined;
                }
                return newMessages;
              });
            }
          } catch {
            // Ignore partial data
          }
        }
      }

      if (convId && assistantContent) {
        await saveMessage(convId, "assistant", assistantContent);
      }

      setIsLoading(false);
    } catch (error) {
      console.error("Chat error:", error);
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to send message",
        variant: "destructive",
      });
      setMessages((prev) => prev.slice(0, -1));
      setIsLoading(false);
    }
  };

  const regenerateLastResponse = async () => {
    if (messages.length < 2) return;
    
    // Find the last user message by iterating backwards
    let lastUserMessageIndex = -1;
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "user") {
        lastUserMessageIndex = i;
        break;
      }
    }
    
    if (lastUserMessageIndex === -1) return;
    
    // Remove all messages after the last user message
    const messagesToKeep = messages.slice(0, lastUserMessageIndex + 1);
    setMessages(messagesToKeep);
    
    // Resend using the last user message
    const lastUserMessage = messages[lastUserMessageIndex].content;
    await sendMessage(lastUserMessage, messagesToKeep);
  };

  return { 
    messages, 
    isLoading, 
    sendMessage, 
    conversationId, 
    loadConversation, 
    startNewConversation,
    regenerateLastResponse
  };
};
