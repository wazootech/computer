/**
 * Turns one Discord message into at most one answer: admission, de-duplication, rate limits,
 * per-person ordering, a typing indicator, the reply, and the notes notice after it.
 */
import type { Ask } from "../answer.ts";
import type { Audience } from "../history.ts";
import { createKeyedQueue } from "../keyed-queue.ts";
import { NOTES_NOTICE } from "../memory.ts";
import { limitMessage, type createRateLimiter } from "../rate-limit.ts";
import { messageLink } from "./audience.ts";
import { admit, type IncomingMessage, type Policy } from "./discord-policy.ts";
import type { ReplyTarget } from "./discord-rest.ts";
import type { ReadRecent } from "./history.ts";

/** Rest is the part of the REST client the handler uses; tests pass a fake. */
export interface Rest {
  reply(target: ReplyTarget, text: string): Promise<number>;
  keepTyping(channelId: string): () => void;
}

/** HandlerDeps is what a message handler needs. */
export interface HandlerDeps {
  readonly policy: Policy;
  readonly limiter: ReturnType<typeof createRateLimiter>;
  readonly rest: Rest;
  readonly ask: Ask;
  /** Reads what came before a mention. Leave it out to pass the agent only the mention. */
  readonly readRecent?: ReadRecent;
  /** Says who can read the channel. Without it, every channel counts as private. */
  readonly readAudience?: (message: IncomingMessage) => Promise<Audience>;
  readonly log: (...parts: unknown[]) => void;
  /** The bot's own user id, known only after READY. */
  readonly botUserId: () => string;
  /** Posted when the agent returns nothing. */
  readonly emptyAnswer?: string;
}

const SEEN_LIMIT = 500;
const reason = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** createMessageHandler returns the function to call for every MESSAGE_CREATE event. */
export function createMessageHandler(
  deps: HandlerDeps,
): (message: IncomingMessage) => Promise<void> {
  const { policy, limiter, rest, ask, log } = deps;
  const queue = createKeyedQueue();
  const seen = new Set<string>();

  return async function handle(message) {
    const admitted = admit(message, deps.botUserId(), policy);
    if (admitted === null || seen.has(message.id)) return;
    seen.add(message.id);
    if (seen.size > SEEN_LIMIT) seen.delete(seen.values().next().value as string);

    const author = message.author ?? { id: "" };
    const verdict = limiter.take(author.id, Date.now());
    if (!verdict.ok) {
      log(`rate limited (${verdict.reason}) in ${message.channel_id}`);
      if (verdict.notify) await rest.reply(message, limitMessage(verdict.reason)).catch(() => 0);
      return;
    }

    const stopTyping = rest.keepTyping(message.channel_id);
    let replyPosted: () => void = () => undefined;
    const posted = new Promise<void>((resolve) => (replyPosted = resolve));
    // The notes notice follows the answer, never precedes it.
    const announce = async (): Promise<void> => {
      await posted;
      await rest.reply(message, NOTES_NOTICE);
    };
    const speaker = {
      id: author.id,
      platform: "discord",
      name: author.global_name ?? author.username,
    };
    await queue
      .run(`${message.channel_id}:${author.id}`, async () => {
        try {
          const answer = await ask({
            text: admitted.question,
            conversationId: message.channel_id,
            speaker,
            messageId: message.id,
            link: messageLink(message),
            readAudience: async () => (await deps.readAudience?.(message)) ?? "private",
            recent: await deps.readRecent?.(message),
            announce,
          });
          const parts = await rest.reply(message, answer || (deps.emptyAnswer ?? "(no answer)"));
          log(`answered ${message.id} in ${message.channel_id} (${String(parts)} part(s))`);
        } catch (error) {
          log(`failed to answer ${message.id}: ${reason(error)}`);
        } finally {
          replyPosted();
        }
      })
      .finally(stopTyping);
  };
}
