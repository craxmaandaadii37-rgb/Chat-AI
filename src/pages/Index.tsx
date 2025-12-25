import { useEffect, useRef, useState } from "react";
import { Bot, Sparkles, Plus, History } from "lucide-react";
import ChatMessage from "@/components/ChatMessage";
import ChatInput from "@/components/ChatInput";
import { ThemeToggle } from "@/components/ThemeToggle";
import { usePublicChat } from "@/hooks/usePublicChat";
import { useToast } from "@/hooks/use-toast";
import { Button } from "@/components/ui/button";
import ConversationHistory from "@/components/ConversationHistory";
import { Sheet, SheetContent, SheetTrigger } from "@/components/ui/sheet";
const Index = () => {
  const {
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
    importConversations
  } = usePublicChat();
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const {
    toast
  } = useToast();
  const [historyOpen, setHistoryOpen] = useState(false);
  const handleSendMessage = async (text: string, files?: File[]) => {
    if (files && files.length > 0) {
      toast({
        title: "File Upload",
        description: `${files.length} file(s) attached (file upload coming soon)`
      });
    }
    await sendMessage(text);
  };
  const handleVoiceMessage = async (audioBlob: Blob) => {
    toast({
      title: "Voice Message",
      description: "Voice transcription coming soon"
    });
  };
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({
      behavior: "smooth"
    });
  };
  useEffect(() => {
    scrollToBottom();
  }, [messages]);
  return <div className="flex h-screen bg-gradient-to-br from-background via-background to-secondary/30">
      <div className="flex flex-col flex-1">
        <header className="border-b border-border bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 sticky top-0 z-10">
          <div className="max-w-4xl mx-auto px-3 sm:px-4 py-3 sm:py-4 flex items-center gap-2 sm:gap-3">
            <Sheet open={historyOpen} onOpenChange={setHistoryOpen}>
              <SheetTrigger asChild>
                <Button variant="ghost" size="icon" className="h-8 w-8 sm:h-9 sm:w-9">
                  <History className="w-4 h-4 sm:w-5 sm:h-5" />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="p-0 w-72">
                <ConversationHistory conversations={conversations} currentId={conversationId} onSelect={loadConversation} onDelete={deleteConversation} onClose={() => setHistoryOpen(false)} onExport={exportConversations} onImport={importConversations} />
              </SheetContent>
            </Sheet>
            <div className="flex items-center justify-center w-8 h-8 sm:w-10 sm:h-10 rounded-full bg-gradient-to-br from-primary to-primary-glow shadow-lg animate-pulse-glow flex-shrink-0">
              <Bot className="w-5 h-5 sm:w-6 sm:h-6 text-primary-foreground" />
            </div>
            <div className="flex-1 min-w-0">
              <h1 className="text-lg sm:text-xl font-bold text-foreground flex items-center gap-2">ChatAI

              <Sparkles className="w-3 h-3 sm:w-4 sm:h-4 text-accent" />
              </h1>
              <p className="text-[10px] sm:text-xs text-muted-foreground truncate">
            </p>
            </div>
            <div className="flex items-center gap-2 flex-shrink-0">
              {messages.length > 0 && <Button variant="outline" size="sm" onClick={clearMessages} className="gap-1.5">
                  <Plus className="w-4 h-4" />
                  <span className="hidden sm:inline">New Chat</span>
                </Button>}
              <ThemeToggle />
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-y-auto">
          <div className="max-w-4xl mx-auto px-3 sm:px-4 py-4 sm:py-8">
            {messages.length === 0 ? <div className="flex flex-col items-center justify-center h-full text-center py-10 sm:py-20 animate-fade-in px-2">
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full bg-gradient-to-br from-primary/10 to-accent/10 flex items-center justify-center mb-4 sm:mb-6 shadow-card">
                  <Bot className="w-8 h-8 sm:w-10 sm:h-10 text-primary" />
                </div>
                <h2 className="text-xl sm:text-2xl font-bold text-foreground mb-2">
                  Welcome to chatAI
                </h2>
                <p className="text-sm sm:text-base text-muted-foreground max-w-md mb-6 sm:mb-8 px-2">
                  Ask me anything! I can help you with questions, generate ideas, explain concepts, write content, and much more.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-3 w-full max-w-2xl">
                  {["Explain quantum computing in simple terms", "Write a creative story about a robot", "Help me brainstorm app ideas", "What are the best practices for React?"].map((suggestion, i) => <button key={i} onClick={() => handleSendMessage(suggestion)} className="text-left p-3 sm:p-4 rounded-xl border border-border bg-card hover:border-primary hover:shadow-card transition-all duration-200 text-xs sm:text-sm text-card-foreground">
                      {suggestion}
                    </button>)}
                </div>
              </div> : <>
                {messages.map((message, index) => <ChatMessage key={index} role={message.role} content={message.content} images={message.images} onRegenerate={regenerateLastResponse} isLastMessage={index === messages.length - 1} />)}
                {isLoading && messages[messages.length - 1]?.role === "user" && <div className="flex gap-3 mb-4 justify-start animate-fade-in">
                    <div className="flex-shrink-0 w-8 h-8 rounded-full bg-gradient-to-br from-primary to-primary-glow flex items-center justify-center shadow-md">
                      <Bot className="w-5 h-5 text-primary-foreground" />
                    </div>
                    <div className="max-w-[70%] rounded-2xl px-4 py-3 bg-card border border-border shadow-message">
                      <div className="flex gap-1">
                        <span className="w-2 h-2 rounded-full bg-primary animate-bounce" style={{
                    animationDelay: "0ms"
                  }} />
                        <span className="w-2 h-2 rounded-full bg-primary animate-bounce" style={{
                    animationDelay: "150ms"
                  }} />
                        <span className="w-2 h-2 rounded-full bg-primary animate-bounce" style={{
                    animationDelay: "300ms"
                  }} />
                      </div>
                    </div>
                  </div>}
                <div ref={messagesEndRef} />
              </>}
          </div>
        </main>

        <ChatInput onSend={handleSendMessage} onVoiceMessage={handleVoiceMessage} disabled={isLoading} />
      </div>
    </div>;
};
export default Index;