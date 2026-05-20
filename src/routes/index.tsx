import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useState, useRef, useCallback } from "react";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport, type UIMessage } from "ai";
import { useServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { loadChatHistory, clearChatHistory } from "@/lib/chat.functions";
import {
  Conversation,
  ConversationContent,
  ConversationEmptyState,
  ConversationScrollButton,
} from "@/components/ai-elements/conversation";
import {
  Message,
  MessageContent,
  MessageResponse,
} from "@/components/ai-elements/message";
import {
  PromptInput,
  PromptInputTextarea,
  PromptInputFooter,
  PromptInputSubmit,
} from "@/components/ai-elements/prompt-input";
import { Shimmer } from "@/components/ai-elements/shimmer";
import { Button } from "@/components/ui/button";
import { Hammer, LogIn, LogOut, Trash2 } from "lucide-react";
import { toast } from "sonner";

export const Route = createFileRoute("/")({
  component: Index,
  head: () => ({
    meta: [
      { title: "Consultant Atelier Construct — materiale și unelte" },
      {
        name: "description",
        content:
          "Discută cu consultantul nostru virtual pentru recomandări de materiale, unelte și calcule pentru proiectele tale de construcții.",
      },
    ],
  }),
});

function Index() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-muted-foreground">
        Se încarcă…
      </div>
    );
  }
  return <ChatApp isGuest={!user} />;
}

function ChatApp({ isGuest }: { isGuest: boolean }) {
  const fetchHistory = useServerFn(loadChatHistory);
  const clearHistory = useServerFn(clearChatHistory);
  const navigate = useNavigate();
  const [initialMessages, setInitialMessages] = useState<UIMessage[] | null>(
    isGuest ? [] : null,
  );
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState("");

  useEffect(() => {
    if (isGuest) return;
    fetchHistory({})
      .then((res) => {
        const msgs: UIMessage[] = (res.rows ?? []).map((r) => ({
          id: r.id,
          role: r.role as UIMessage["role"],
          parts: r.parts as UIMessage["parts"],
        }));
        setInitialMessages(msgs);
      })
      .catch(() => setInitialMessages([]));
  }, [fetchHistory, isGuest]);

  if (initialMessages === null) {
    return (
      <div className="min-h-screen flex items-center justify-center text-muted-foreground">
        Se încarcă conversația…
      </div>
    );
  }

  return (
    <ChatWindow
      isGuest={isGuest}
      initialMessages={initialMessages}
      onClear={async () => {
        if (isGuest) {
          window.location.reload();
          return;
        }
        await clearHistory({});
        window.location.reload();
      }}
      onSignIn={() => navigate({ to: "/login" })}
      onSignOut={async () => {
        await supabase.auth.signOut();
        navigate({ to: "/login" });
      }}
      inputRef={inputRef}
      text={text}
      setText={setText}
    />
  );
}

function ChatWindow({
  isGuest,
  initialMessages,
  onClear,
  onSignIn,
  onSignOut,
  inputRef,
  text,
  setText,
}: {
  isGuest: boolean;
  initialMessages: UIMessage[];
  onClear: () => Promise<void>;
  onSignIn: () => void;
  onSignOut: () => Promise<void>;
  inputRef: React.RefObject<HTMLTextAreaElement | null>;
  text: string;
  setText: (v: string) => void;
}) {
  const transport = useRef(
    new DefaultChatTransport({
      api: "/api/chat",
      fetch: async (input, init) => {
        const { data } = await supabase.auth.getSession();
        const token = data.session?.access_token;
        const headers = new Headers(init?.headers);
        if (token) headers.set("Authorization", `Bearer ${token}`);
        return fetch(input, { ...init, headers });
      },
    }),
  ).current;

  const { messages, sendMessage, status, error } = useChat({
    messages: initialMessages,
    transport,
    onError: (err) => toast.error(err.message || "Eroare la trimiterea mesajului"),
  });

  const focusInput = useCallback(() => {
    requestAnimationFrame(() => inputRef.current?.focus());
  }, [inputRef]);

  useEffect(() => {
    focusInput();
  }, [focusInput]);

  useEffect(() => {
    if (status === "ready" || status === "error") focusInput();
  }, [status, focusInput]);

  const isBusy = status === "submitted" || status === "streaming";

  const handleSubmit = async () => {
    const trimmed = text.trim();
    if (!trimmed || isBusy) return;
    setText("");
    await sendMessage({ text: trimmed });
    focusInput();
  };

  return (
    <div className="flex h-screen flex-col bg-background">
      <header className="border-b bg-card">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-lg bg-primary text-primary-foreground flex items-center justify-center">
              <Hammer className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-sm font-semibold leading-none">Atelier Construct</h1>
              <p className="text-xs text-muted-foreground mt-0.5">Consultant virtual materiale & unelte</p>
            </div>
          </div>
          <div className="flex items-center gap-1">
            {messages.length > 0 && (
              <Button variant="ghost" size="sm" onClick={onClear} title="Șterge conversația">
                <Trash2 className="h-4 w-4" />
                <span className="hidden sm:inline">Conversație nouă</span>
              </Button>
            )}
            {isGuest ? (
              <Button variant="default" size="sm" onClick={onSignIn} title="Conectează-te">
                <LogIn className="h-4 w-4" />
                <span className="hidden sm:inline">Conectează-te</span>
              </Button>
            ) : (
              <Button variant="ghost" size="sm" onClick={onSignOut} title="Deconectează-te">
                <LogOut className="h-4 w-4" />
                <span className="hidden sm:inline">Ieșire</span>
              </Button>
            )}
          </div>
        </div>
        {isGuest && (
          <div className="border-t bg-muted/40">
            <div className="mx-auto max-w-3xl px-4 py-2 text-xs text-muted-foreground">
              Navighezi ca vizitator. Conversația nu este salvată, iar pentru finalizarea unei achiziții este necesar un cont.
            </div>
          </div>
        )}
      </header>

      <Conversation className="flex-1">
        <ConversationContent className="mx-auto w-full max-w-3xl">
          {messages.length === 0 ? (
            <ConversationEmptyState
              icon={<Hammer className="h-8 w-8" />}
              title="Bun venit la Atelier Construct"
              description="Spune-mi ce proiect ai în plan și te ajut cu materialele, uneltele și calculele necesare."
            />
          ) : (
            messages.map((m) => (
              <Message key={m.id} from={m.role === "user" ? "user" : "assistant"}>
                <MessageContent>
                  {m.parts.map((part, i) => {
                    if (part.type === "text") {
                      return m.role === "assistant" ? (
                        <MessageResponse key={i}>{part.text}</MessageResponse>
                      ) : (
                        <p key={i} className="whitespace-pre-wrap">{part.text}</p>
                      );
                    }
                    return null;
                  })}
                </MessageContent>
              </Message>
            ))
          )}
          {status === "submitted" && (
            <Message from="assistant">
              <MessageContent>
                <Shimmer>Mă gândesc…</Shimmer>
              </MessageContent>
            </Message>
          )}
          {error && (
            <div className="text-sm text-destructive px-2">A apărut o eroare. Încearcă din nou.</div>
          )}
        </ConversationContent>
        <ConversationScrollButton />
      </Conversation>

      <div className="border-t bg-card">
        <div className="mx-auto w-full max-w-3xl p-3">
          <PromptInput
            onSubmit={(_msg, e) => {
              e.preventDefault();
              void handleSubmit();
            }}
          >
            <PromptInputTextarea
              ref={inputRef}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Întreabă despre materiale, unelte sau cere un calcul…"
              autoFocus
            />
            <PromptInputFooter className="justify-end">
              <PromptInputSubmit status={status} disabled={!text.trim() || isBusy} />
            </PromptInputFooter>
          </PromptInput>
          <p className="mt-2 text-center text-[11px] text-muted-foreground">
            Asistentul oferă recomandări orientative. Pentru lucrări structurale, consultă un inginer.
          </p>
        </div>
      </div>
    </div>
  );
}
