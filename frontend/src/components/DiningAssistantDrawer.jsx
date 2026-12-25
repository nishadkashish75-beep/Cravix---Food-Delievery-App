import { useEffect, useRef, useState } from "react";
import {
  ExternalLink,
  Loader2,
  MapPin,
  MessageSquare,
  Send,
  Trash2,
  X
} from "lucide-react";
const DiningAssistantDrawer = ({
  isOpen,
  onClose,
  user,
  location,
  messages,
  sending,
  error,
  onSendMessage,
  onClearChat,
  onSignIn
}) => {
  const [input, setInput] = useState("");
  const [mode, setMode] = useState("maps");
  const scrollEndRef = useRef(null);
  useEffect(() => {
    if (isOpen) {
      scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [isOpen, messages.length, sending]);
  if (!isOpen) return null;
  const starterPrompts = [
    `Best biryani and North Indian spots in ${location.locality}`,
    `Plan a 3-course pure veg dinner under \u20B9800`,
    `Top-rated dessert & specialty coffee cafes near ${location.locality}`
  ];
  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || sending) return;
    setInput("");
    await onSendMessage(trimmed, mode);
  };
  return <div
    className="fixed inset-0 z-50 flex justify-end bg-black/50 backdrop-blur-[2px]"
    role="dialog"
    aria-modal="true"
    aria-label="Cravix Dining Assistant"
  >
      <div className="w-full max-w-md bg-white dark:bg-[#17191E] h-full flex flex-col shadow-2xl border-l border-neutral-200 dark:border-neutral-800">
        {
    /* Header */
  }
        <div className="px-5 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold text-[#1C1C1C] dark:text-neutral-100 flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-brand shrink-0" />
              Dining Concierge
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 truncate">
              {location.locality}, {location.city} · Powered by Gemini
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {messages.length > 0 && <button
    type="button"
    onClick={onClearChat}
    disabled={sending}
    title="Clear conversation"
    className="p-2 rounded-lg text-neutral-500 dark:text-neutral-400 hover:text-brand hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
  >
                <Trash2 className="w-4 h-4" />
              </button>}
            <button
    type="button"
    onClick={onClose}
    aria-label="Close Dining Assistant"
    className="p-2 rounded-lg text-neutral-500 dark:text-neutral-400 hover:bg-neutral-100 dark:hover:bg-neutral-800 cursor-pointer"
  >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {
    /* Model Mode Selector */
  }
        <div className="px-5 py-2.5 border-b border-neutral-100 dark:border-neutral-800 bg-neutral-50 dark:bg-[#14161B] flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-neutral-600 dark:text-neutral-400">
            Assistant Mode
          </span>
          <div className="flex items-center gap-1 p-1 bg-neutral-200/70 dark:bg-[#1F2229] rounded-lg">
            <button
    type="button"
    onClick={() => setMode("maps")}
    className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${mode === "maps" ? "bg-white dark:bg-[#2A2E37] text-[#1C1C1C] dark:text-neutral-100 shadow-sm" : "text-neutral-600 dark:text-neutral-400 hover:text-[#1C1C1C] dark:hover:text-neutral-100"}`}
  >
              Maps Guide
            </button>
            <button
    type="button"
    onClick={() => setMode("fast")}
    className={`px-2.5 py-1 text-xs font-semibold rounded-md transition-colors whitespace-nowrap cursor-pointer ${mode === "fast" ? "bg-white dark:bg-[#2A2E37] text-[#1C1C1C] dark:text-neutral-100 shadow-sm" : "text-neutral-600 dark:text-neutral-400 hover:text-[#1C1C1C] dark:hover:text-neutral-100"}`}
  >
              Quick Assist
            </button>
          </div>
        </div>

        {
    /* Scrollable Conversation Thread */
  }
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {!user && <div className="p-3 rounded-xl bg-neutral-50 dark:bg-[#1F2229] border border-neutral-200 dark:border-neutral-800 flex items-center justify-between gap-3">
              <span className="text-xs text-neutral-600 dark:text-neutral-400">
                Sign in to save your dining chats across sessions.
              </span>
              <button
    type="button"
    onClick={onSignIn}
    className="px-2.5 py-1 rounded-lg bg-brand text-white text-xs font-bold shrink-0 cursor-pointer"
  >
                Sign In
              </button>
            </div>}

          {messages.length === 0 ? <div className="py-6 space-y-5">
              <div className="space-y-1.5">
                <h3 className="text-sm font-bold text-[#1C1C1C] dark:text-neutral-100">
                  Ask for dish pairings, local spots, or meal plans
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
                  Use Maps Guide for real-world Google Maps restaurant grounding around{" "}
                  {location.locality}, or switch to Quick Assist for instant menu ideas.
                </p>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-semibold text-neutral-500 dark:text-neutral-400">
                  Try asking:
                </p>
                {starterPrompts.map((prompt) => <button
    key={prompt}
    type="button"
    disabled={sending}
    onClick={() => onSendMessage(prompt, mode)}
    className="w-full text-left px-3.5 py-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 hover:border-brand bg-white dark:bg-[#1F2229] text-xs font-medium text-[#1C1C1C] dark:text-neutral-100 transition-colors cursor-pointer"
  >
                    {prompt}
                  </button>)}
              </div>
            </div> : messages.map((msg) => <div
    key={msg.id}
    className={`flex flex-col ${msg.role === "user" ? "items-end" : "items-start"}`}
  >
                <div
    className={`max-w-[90%] rounded-2xl px-4 py-3 text-xs leading-relaxed whitespace-pre-line ${msg.role === "user" ? "bg-brand text-white rounded-br-sm" : "bg-neutral-100 dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 rounded-bl-sm"}`}
  >
                  {msg.text}
                </div>

                {
    /* Clickable Grounded Google Maps Place Links & Review Snippets */
  }
                {msg.role === "model" && msg.places && msg.places.length > 0 && <div className="mt-2 w-[90%] space-y-2">
                    <div className="text-[11px] font-bold text-neutral-500 dark:text-neutral-400">
                      Google Maps Places Referenced
                    </div>
                    {msg.places.map((place, idx) => <div
    key={`${place.uri}_${idx}`}
    className="p-2.5 rounded-xl border border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#1F2229] space-y-1"
  >
                        <a
    href={place.uri}
    target="_blank"
    rel="noopener noreferrer"
    className="inline-flex items-center gap-1.5 text-xs font-bold text-brand hover:underline"
  >
                          <MapPin className="w-3.5 h-3.5 shrink-0" />
                          <span>{place.title}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                        {place.reviewSnippets && place.reviewSnippets.length > 0 && <div className="pl-5 space-y-1">
                            {place.reviewSnippets.map((snip, sIdx) => <p key={sIdx} className="text-[11px] text-neutral-600 dark:text-neutral-400 leading-snug">
                                "{snip.text}"
                              </p>)}
                          </div>}
                      </div>)}
                  </div>}
              </div>)}

          {sending && <div className="flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
              <Loader2 className="w-4 h-4 animate-spin text-brand" />
              <span>
                {mode === "maps" ? `Searching local spots near ${location.locality}...` : "Preparing quick culinary suggestions..."}
              </span>
            </div>}

          {error && <div className="p-3 rounded-xl bg-brand/10 text-brand text-xs font-medium">
              {error}
            </div>}

          <div ref={scrollEndRef} />
        </div>

        {
    /* Input Composer */
  }
        <form
    onSubmit={handleSubmit}
    className="p-4 border-t border-neutral-200 dark:border-neutral-800 bg-white dark:bg-[#17191E] flex items-center gap-2"
  >
          <input
    type="text"
    value={input}
    onChange={(e) => setInput(e.target.value)}
    maxLength={1e3}
    placeholder="Ask for restaurants, dishes, or meal ideas..."
    className="flex-1 px-3.5 py-2.5 text-sm bg-neutral-50 dark:bg-[#1F2229] text-[#1C1C1C] dark:text-neutral-100 placeholder:text-neutral-400 dark:placeholder:text-neutral-500 border border-neutral-200 dark:border-neutral-700 rounded-xl focus:outline-none focus:border-brand"
  />
          <button
    type="submit"
    disabled={sending || !input.trim()}
    aria-label="Send message"
    className="p-2.5 rounded-xl bg-brand hover:bg-brand-dark disabled:opacity-50 text-white cursor-pointer shrink-0"
  >
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>;
};
export {
  DiningAssistantDrawer
};
