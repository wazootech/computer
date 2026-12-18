/**
 * An Agent adapter for any OpenAI-compatible chat completions API. It keeps a small bounded
 * history per session id in memory, so a caller can continue a conversation with the id returned
 * by the previous ask. Nothing here knows about Discord or a hosted agent platform.
 */
import type { Agent } from "../agent.ts";

/** HttpAgentOptions configures one chat-completions adapter. */
export interface HttpAgentOptions {
  readonly id: string;
  readonly apiBase: string;
  readonly apiKey: string;
  readonly model: string;
  readonly system?: string;
  readonly maxTurns?: number;
  readonly fetch?: typeof fetch;
}

interface Message {
  readonly role: "system" | "user" | "assistant";
  readonly content: string;
}

interface Completion {
  readonly choices?: readonly { readonly message?: { readonly content?: unknown } }[];
}

const DEFAULT_MAX_TURNS = 20;

/** createHttpAgent returns an Agent backed by an OpenAI-compatible chat completions endpoint. */
export function createHttpAgent(options: HttpAgentOptions): Agent {
  const histories = new Map<string, Message[]>();
  const send = options.fetch ?? fetch;
  const limit = (options.maxTurns ?? DEFAULT_MAX_TURNS) * 2;
  const base = options.apiBase.replace(/\/+$/u, "");

  return {
    id: options.id,
    async ask(text: string, sessionId?: string): Promise<{ reply: string; sessionId: string }> {
      const key = sessionId ?? crypto.randomUUID();
      const stored = histories.get(key) ?? [];
      const userMessage: Message = { role: "user", content: text };
      const system: Message[] =
        options.system === undefined ? [] : [{ role: "system", content: options.system }];
      const messages = [...system, ...stored, userMessage];
      const response = await send(`${base}/v1/chat/completions`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${options.apiKey}`,
        },
        body: JSON.stringify({ model: options.model, messages }),
      });
      if (!response.ok)
        throw new Error(
          `chat completions returned ${String(response.status)}: ${await response.text()}`,
        );
      const body = (await response.json()) as Completion;
      const content = body.choices?.[0]?.message?.content;
      if (typeof content !== "string")
        throw new Error("chat completions reply has no text content");
      const assistantMessage: Message = { role: "assistant", content };
      histories.set(key, [...stored, userMessage, assistantMessage].slice(-limit));
      return { reply: content, sessionId: key };
    },
  };
}
