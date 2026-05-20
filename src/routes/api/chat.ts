import "@tanstack/react-start";
import { createFileRoute } from "@tanstack/react-router";
import { convertToModelMessages, streamText, type UIMessage } from "ai";
import { createClient } from "@supabase/supabase-js";
import { createLovableAiGatewayProvider } from "@/lib/ai-gateway";
import { CONSULTANT_SYSTEM_PROMPT } from "@/lib/system-prompt";

export const Route = createFileRoute("/api/chat")({
  server: {
    handlers: {
      POST: async ({ request }: { request: Request }) => {
        // Optional auth: if a bearer token is present, persist messages for that user.
        // Guests can chat without an account; their messages are not persisted.
        let userId: string | null = null;
        let supabase: any = null;

        const authHeader = request.headers.get("authorization");
        if (authHeader?.startsWith("Bearer ")) {
          const token = authHeader.slice(7);
          const SUPABASE_URL = process.env.SUPABASE_URL!;
          const SUPABASE_PUBLISHABLE_KEY = process.env.SUPABASE_PUBLISHABLE_KEY!;
          const client = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
            global: { headers: { Authorization: `Bearer ${token}` } },
            auth: { persistSession: false, autoRefreshToken: false },
          });
          const { data: claimsData } = await client.auth.getClaims(token);
          if (claimsData?.claims?.sub) {
            userId = claimsData.claims.sub as string;
            supabase = client;
          }
        }

        const body = (await request.json()) as { messages?: UIMessage[] };
        const messages = body.messages ?? [];
        if (!Array.isArray(messages) || messages.length === 0) {
          return new Response("Messages required", { status: 400 });
        }

        const apiKey = process.env.LOVABLE_API_KEY;
        if (!apiKey) {
          return new Response("Missing LOVABLE_API_KEY", { status: 500 });
        }

        const gateway = createLovableAiGatewayProvider(apiKey);
        const model = gateway("google/gemini-3-flash-preview");

        const result = streamText({
          model,
          system: CONSULTANT_SYSTEM_PROMPT,
          messages: await convertToModelMessages(messages),
        });

        return result.toUIMessageStreamResponse({
          originalMessages: messages,
          onFinish: async ({ messages: finalMessages }) => {
            if (!userId || !supabase) return; // guest — do not persist
            try {
              const lastUser = [...messages].reverse().find((m) => m.role === "user");
              const lastAssistant = finalMessages[finalMessages.length - 1];
              const rows: Array<{ user_id: string; role: string; parts: unknown }> = [];
              if (lastUser) {
                rows.push({ user_id: userId, role: "user", parts: lastUser.parts });
              }
              if (lastAssistant && lastAssistant.role === "assistant") {
                rows.push({
                  user_id: userId,
                  role: "assistant",
                  parts: lastAssistant.parts,
                });
              }
              if (rows.length > 0) {
                const { error } = await supabase.from("chat_messages").insert(rows);
                if (error) console.error("[chat persist]", error);
              }
            } catch (e) {
              console.error("[chat persist exception]", e);
            }
          },
        });
      },
    },
  },
});
