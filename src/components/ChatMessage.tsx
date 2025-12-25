import { cn } from "@/lib/utils";
import { Bot, User, Copy, Heart, Reply, Share2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useToast } from "@/hooks/use-toast";
import { useState } from "react";
import ReactMarkdown from "react-markdown";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { oneDark } from "react-syntax-highlighter/dist/esm/styles/prism";

interface ChatMessageProps {
  role: "user" | "assistant";
  content: string;
  images?: string[];
  onRegenerate?: () => void;
  isLastMessage?: boolean;
}

const ChatMessage = ({ role, content, images, onRegenerate, isLastMessage }: ChatMessageProps) => {
  const isUser = role === "user";
  const { toast } = useToast();
  const [isLiked, setIsLiked] = useState(false);

  const handleCopy = async () => {
    await navigator.clipboard.writeText(content);
    toast({
      title: "Copied to clipboard",
      description: "Message copied successfully",
    });
  };

  const handleLike = () => {
    setIsLiked(!isLiked);
    toast({
      title: isLiked ? "Like removed" : "Liked",
      description: isLiked ? "You unliked this message" : "You liked this message",
    });
  };

  const handleRespond = () => {
    toast({
      title: "Respond",
      description: "Reply feature coming soon",
    });
  };

  const handleShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          text: content,
          title: "chatAI Message",
        });
      } catch (err) {
        // User cancelled or error
      }
    } else {
      await navigator.clipboard.writeText(content);
      toast({
        title: "Copied to clipboard",
        description: "Message copied for sharing",
      });
    }
  };

  return (
    <div
      className={cn(
        "flex gap-2 sm:gap-3 mb-3 sm:mb-4 animate-slide-up group",
        isUser ? "justify-end" : "justify-start"
      )}
    >
      {!isUser && (
        <div className="flex-shrink-0 w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-gradient-to-br from-primary to-primary-glow flex items-center justify-center shadow-md">
          <Bot className="w-4 h-4 sm:w-5 sm:h-5 text-primary-foreground" />
        </div>
      )}
      
      <div className="flex flex-col gap-1 sm:gap-2 max-w-[85%] sm:max-w-[75%] md:max-w-[70%]">
        <div
          className={cn(
            "rounded-2xl px-3 py-2 sm:px-4 sm:py-3 shadow-message",
            isUser
              ? "bg-gradient-to-br from-primary to-primary-glow text-primary-foreground"
              : "bg-card text-card-foreground border border-border"
          )}
        >
          {isUser ? (
            <p className="text-xs sm:text-sm leading-relaxed whitespace-pre-wrap break-words">
              {content}
            </p>
          ) : (
            <div className="space-y-2">
              {images && images.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {images.map((img, idx) => (
                    <img 
                      key={idx} 
                      src={img} 
                      alt={`Generated image ${idx + 1}`}
                      className="rounded-lg max-w-full h-auto"
                    />
                  ))}
                </div>
              )}
              <div className="text-xs sm:text-sm leading-relaxed prose prose-sm dark:prose-invert max-w-none">
                <ReactMarkdown
                    components={{
                      code({ node, inline, className, children, ...props }: any) {
                        const match = /language-(\w+)/.exec(className || "");
                        const codeString = String(children).replace(/\n$/, "");
                        
                        const handleCodeCopy = async () => {
                          await navigator.clipboard.writeText(codeString);
                        };
                        
                        return !inline && match ? (
                          <div className="relative group/code my-2">
                            <div className="flex items-center justify-between bg-[#282c34] text-muted-foreground px-4 py-2 rounded-t-md text-xs">
                              <span className="font-mono">{match[1]}</span>
                              <button
                                onClick={handleCodeCopy}
                                className="flex items-center gap-1.5 hover:text-foreground transition-colors"
                              >
                                <Copy className="h-3.5 w-3.5" />
                                <span>Copy code</span>
                              </button>
                            </div>
                            <SyntaxHighlighter
                              style={oneDark}
                              language={match[1]}
                              PreTag="div"
                              className="!rounded-t-none !mt-0 rounded-b-md"
                              {...props}
                            >
                              {codeString}
                            </SyntaxHighlighter>
                          </div>
                        ) : (
                          <code className="bg-muted px-1.5 py-0.5 rounded text-xs" {...props}>
                            {children}
                          </code>
                        );
                      },
                    p: ({ children }) => <p className="mb-2 last:mb-0">{children}</p>,
                    ul: ({ children }) => <ul className="list-disc list-inside mb-2 space-y-1">{children}</ul>,
                    ol: ({ children }) => <ol className="list-decimal list-inside mb-2 space-y-1">{children}</ol>,
                    li: ({ children }) => <li className="ml-4">{children}</li>,
                    h1: ({ children }) => <h1 className="text-xl font-bold mb-2 mt-4">{children}</h1>,
                    h2: ({ children }) => <h2 className="text-lg font-bold mb-2 mt-3">{children}</h2>,
                    h3: ({ children }) => <h3 className="text-base font-bold mb-2 mt-2">{children}</h3>,
                    blockquote: ({ children }) => (
                      <blockquote className="border-l-4 border-muted-foreground/30 pl-4 italic my-2">
                        {children}
                      </blockquote>
                    ),
                    a: ({ children, href }) => (
                      <a href={href} className="text-primary hover:underline" target="_blank" rel="noopener noreferrer">
                        {children}
                      </a>
                    ),
                  }}
                >
                  {content}
                </ReactMarkdown>
              </div>
            </div>
          )}
        </div>

        {!isUser && (
          <div className="flex gap-0.5 sm:gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
            {isLastMessage && onRegenerate && (
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6 sm:h-7 sm:w-7"
                onClick={onRegenerate}
              >
                <RefreshCw className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6 sm:h-7 sm:w-7"
              onClick={handleCopy}
            >
              <Copy className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6 sm:h-7 sm:w-7"
              onClick={handleLike}
            >
              <Heart className={cn("h-3 w-3 sm:h-3.5 sm:w-3.5", isLiked && "fill-current text-red-500")} />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6 sm:h-7 sm:w-7 hidden sm:flex"
              onClick={handleRespond}
            >
              <Reply className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6 sm:h-7 sm:w-7"
              onClick={handleShare}
            >
              <Share2 className="h-3 w-3 sm:h-3.5 sm:w-3.5" />
            </Button>
          </div>
        )}
      </div>

      {isUser && (
        <div className="flex-shrink-0 w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-muted flex items-center justify-center shadow-md">
          <User className="w-4 h-4 sm:w-5 sm:h-5 text-muted-foreground" />
        </div>
      )}
    </div>
  );
};

export default ChatMessage;
