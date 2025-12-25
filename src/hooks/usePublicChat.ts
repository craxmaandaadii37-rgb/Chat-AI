import { useState, useEffect, useCallback } from "react";
import { useToast } from "@/hooks/use-toast";

type Message = {
  role: "user" | "assistant";
  content: string;
  images?: string[];
};

type Conversation = {
  id: string;
  title: string;
  messages: Message[];
  updatedAt: number;
};

const STORAGE_KEY = "chat_conversations";
const MAX_CONVERSATIONS = 20;

const generateId = () => Math.random().toString(36).substring(2, 15);

const getConversations = (): Conversation[] => {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored ? JSON.parse(stored) : [];
  } catch {
    return [];
  }
};

const saveConversations = (conversations: Conversation[]) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(conversations.slice(0, MAX_CONVERSATIONS)));
  } catch {
    // Storage full or unavailable
  }
};

export const usePublicChat = () => {
  const [messages, setMessages] = useState<Message[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const { toast } = useToast();

  const CHAT_URL = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/public-chat`;

  // Load conversations on mount
  useEffect(() => {
    setConversations(getConversations());
  }, []);

  // Save current conversation when messages change
  useEffect(() => {
    if (messages.length === 0 || !conversationId) return;

    const title = messages[0]?.content.slice(0, 50) || "New Chat";
    const updatedConversation: Conversation = {
      id: conversationId,
      title,
      messages,
      updatedAt: Date.now(),
    };

    setConversations((prev) => {
      const filtered = prev.filter((c) => c.id !== conversationId);
      const updated = [updatedConversation, ...filtered].slice(0, MAX_CONVERSATIONS);
      saveConversations(updated);
      return updated;
    });
  }, [messages, conversationId]);

  const sendMessage = async (userMessage: string, messagesToSend?: Message[]) => {
    // Start new conversation if none exists
    if (!conversationId) {
      setConversationId(generateId());
    }

    const newUserMessage: Message = { role: "user", content: userMessage };
    const messageContext = messagesToSend || [...messages, newUserMessage];
    
    if (!messagesToSend) {
      setMessages((prev) => [...prev, newUserMessage]);
    }
    setIsLoading(true);

    let assistantContent = "";
    let assistantImages: string[] = [];

    try {
      const response = await fetch(CHAT_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messages: messageContext,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        
        if (response.status === 429) {
          toast({
            title: "Rate Limit Exceeded",
            description: "Too many requests. Please wait a moment and try again.",
            variant: "destructive",
          });
          setMessages((prev) => prev.slice(0, -1));
          setIsLoading(false);
          return;
        }
        
        if (response.status === 402) {
          toast({
            title: "Service Temporarily Unavailable",
            description: "Please try again later.",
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
    
    let lastUserMessageIndex = -1;
    for (let i = messages.length - 1; i >= 0; i--) {
      if (messages[i].role === "user") {
        lastUserMessageIndex = i;
        break;
      }
    }
    
    if (lastUserMessageIndex === -1) return;
    
    const messagesToKeep = messages.slice(0, lastUserMessageIndex + 1);
    setMessages(messagesToKeep);
    
    const lastUserMessage = messages[lastUserMessageIndex].content;
    await sendMessage(lastUserMessage, messagesToKeep);
  };

  const clearMessages = useCallback(() => {
    setMessages([]);
    setConversationId(null);
  }, []);

  const loadConversation = useCallback((id: string) => {
    const conversation = conversations.find((c) => c.id === id);
    if (conversation) {
      setMessages(conversation.messages);
      setConversationId(conversation.id);
    }
  }, [conversations]);

  const deleteConversation = useCallback((id: string) => {
    setConversations((prev) => {
      const updated = prev.filter((c) => c.id !== id);
      saveConversations(updated);
      return updated;
    });
    if (conversationId === id) {
      clearMessages();
    }
  }, [conversationId, clearMessages]);

  const exportConversations = useCallback(() => {
    const data = {
      version: 1,
      exportedAt: new Date().toISOString(),
      conversations,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `chat-history-${new Date().toISOString().split("T")[0]}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast({ title: "Exported", description: "Conversation history downloaded." });
  }, [conversations, toast]);

  const importConversations = useCallback((file: File) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = JSON.parse(e.target?.result as string);
        if (!data.conversations || !Array.isArray(data.conversations)) {
          throw new Error("Invalid format");
        }
        const imported = data.conversations as Conversation[];
        setConversations((prev) => {
          const existingIds = new Set(prev.map((c) => c.id));
          const newConversations = imported.filter((c) => !existingIds.has(c.id));
          const merged = [...newConversations, ...prev].slice(0, MAX_CONVERSATIONS);
          saveConversations(merged);
          return merged;
        });
        toast({ title: "Imported", description: `${imported.length} conversations imported.` });
      } catch {
        toast({ title: "Error", description: "Invalid file format.", variant: "destructive" });
      }
    };
    reader.readAsText(file);
  }, [toast]);

  return { 
    messages, 
    isLoading, 
    sendMessage, 
    regenerateLastResponse,
    clearMessages,
    conversations,
    conversationId,
    loadConversation,
    deleteConversation,
    exportConversations,
    importConversations,
  };
};
