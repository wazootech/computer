
/**
 * Turns one Slack message into at most one answer: admission, de-duplication, rate limits,
 * per-person ordering, a typing indicator, the reply, and the notes notice after it.
 */
import type { Ask } from "../answer.ts";
import { createKeyedQueue } from "../keyed-queue.ts";
import { NOTES_NOTICE } from "../memory.ts";
import { limitMessage, type createRateLimiter } from "../rate-limit.ts";
import { admit, type IncomingSlackEvent, type Policy } from "./policy.ts";
import type { WebClient } from '@slack/web-api';

/** ReplyTarget is the part of a Slack message that replies use. */
export interface ReplyTarget {
  readonly channel: string;
  readonly thread_ts?: string;
}

/** Rest is the part of the REST client the handler uses; tests pass a fake. */
export interface Rest {
  reply(target: ReplyTarget, text: string): Promise<number>;
  // Slack doesn't have a direct "typing" indicator API for bots in Socket Mode
  // keepTyping(channelId: string): () => void;
}

/** HandlerDeps is what a message handler needs. */
export interface HandlerDeps {
  readonly policy: Policy;
  readonly limiter: ReturnType<typeof createRateLimiter>;
  readonly slackWebClient: WebClient; // Use the WebClient for replying
  readonly ask: Ask;
  readonly log: (...parts: unknown[]) => void;
  /** The bot's own user id, known only after connection. */
  readonly botUserId: () => string;
  /** Posted when the agent returns nothing. */
  readonly emptyAnswer?: string;
}

const SEEN_LIMIT = 500;
const reason = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** createMessageHandler returns the function to call for every incoming Slack event. */
export function createMessageHandler(
  deps: HandlerDeps,
): (event: IncomingSlackEvent) => Promise<void> {
  const { policy, limiter, slackWebClient, ask, log } = deps;
  const queue = createKeyedQueue();
  const seen = new Set<string>(); // To de-duplicate events, if Slack sends retries

  return async function handle(event) {
    // For simplicity, we'll use the event ID as a de-duplication key, if available.
    // Slack events have a `event_id` or `ts` that can be used.
    const eventId = (event as any).event_id || event.event.ts;
    if (eventId === undefined) {
      log('Warning: Received Slack event without an ID, cannot de-duplicate.', event);
    } else if (seen.has(eventId)) {
      log(`Ignoring seen Slack event: ${eventId}`);
      return;
    }

    const admitted = admit(event, deps.botUserId(), policy);
    if (admitted === null) return;

    if (eventId) {
      seen.add(eventId);
      if (seen.size > SEEN_LIMIT) seen.delete(seen.values().next().value as string);
    }

    const authorId = event.event.user ?? '';
    const verdict = limiter.take(authorId, Date.now());
    if (!verdict.ok) {
      log(`rate limited (${verdict.reason}) in ${event.event.channel}`);
      if (verdict.notify) {
        await slackWebClient.chat.postMessage({
          channel: event.event.channel!,
          thread_ts: event.event.ts,
          text: limitMessage(verdict.reason),
        }).catch(() => 0);
      }
      return;
    }

    // Slack doesn't have a direct "typing" indicator for bots via Socket Mode in the same way Discord does.
    // const stopTyping = rest.keepTyping(message.channel_id);

    let replyPosted: () => void = () => undefined;
    const posted = new Promise<void>((resolve) => (replyPosted = resolve));
    // The notes notice follows the answer, never precedes it.
    const announce = async (): Promise<void> => {
      await posted;
      if (event.event.channel) {
        await slackWebClient.chat.postMessage({
          channel: event.event.channel,
          thread_ts: event.event.ts,
          text: NOTES_NOTICE,
        });
      }
    };
    const speaker = {
      id: authorId,
      platform: "slack",
      name: (event.event as any).user_name ?? authorId, // user_name might not be present on all events
    };

    await queue
      .run(`${event.event.channel}:${authorId}`, async () => {
        try {
          const text = admitted.question;
          const conversationId = event.event.channel!;
          const answer = await ask({ text, conversationId, speaker, announce });
          if (event.event.channel) {
            const result = await slackWebClient.chat.postMessage({
              channel: event.event.channel,
              thread_ts: event.event.ts,
              text: answer || (deps.emptyAnswer ?? "(no answer)"),
            });
            log(`answered ${eventId} in ${event.event.channel} (ts: ${result.ts})`);
          }
        } catch (error) {
          log(`failed to answer ${eventId}: ${reason(error)}`);
        } finally {
          replyPosted();
        }
      })
      .finally(() => {}); // No stopTyping equivalent for Slack bots in Socket Mode
  };
}
