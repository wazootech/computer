/**
 * Reads the messages before a mention, from the one channel or thread it was posted in. A failed
 * read is logged, and the bot answers without them. It needs Read Message History in the channel.
 */
import type { RecentContext, RecentMessage } from "../recent.ts";
import { REPLY, type IncomingMessage } from "./discord-policy.ts";
import { linkParts, THREAD_STARTER, toRecent } from "./message.ts";

/** DEFAULT_RECENT_MESSAGES is how many earlier messages the agent sees unless configured. */
export const DEFAULT_RECENT_MESSAGES = 10;
/** MAX_RECENT_MESSAGES is the most Discord returns in one read. */
export const MAX_RECENT_MESSAGES = 100;
/** How many more messages the agent gets each time it asks to read further back. */
const EARLIER_MESSAGES = 50;

/** HistoryDeps is what a history reader needs. */
export interface HistoryDeps {
  /** GETs a Discord API path and returns the parsed body. */
  readonly get: (path: string) => Promise<unknown>;
  /** How many earlier messages to read; 0 reads nothing, not even the message replied to. */
  readonly limit: number;
  /** The bot's own user id, known only after READY. */
  readonly botUserId: () => string;
  readonly log: (...parts: unknown[]) => void;
  /** The notice the bot posts about notes, which is left out. Defaults to the runtime's own. */
  readonly notesNotice?: string;
}

/** ReadRecent returns what came before a message, or undefined when turned off. It never rejects. */
export type ReadRecent = (message: IncomingMessage) => Promise<RecentContext | undefined>;

const reason = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** createHistoryReader returns the function that reads what came before a mention. */
export function createHistoryReader(deps: HistoryDeps): ReadRecent {
  const { get, limit, log } = deps;
  if (!Number.isInteger(limit) || limit < 0 || limit > MAX_RECENT_MESSAGES)
    throw new RangeError(
      `recentMessages must be a whole number from 0 to ${String(MAX_RECENT_MESSAGES)}`,
    );

  async function readWindow(
    channel: string,
    before: string,
    count = limit,
  ): Promise<readonly IncomingMessage[]> {
    const body = await get(`/channels/${channel}/messages?before=${before}&limit=${String(count)}`);
    if (!Array.isArray(body)) throw new Error("discord returned no message list");
    // Without the permission, Discord answers with an empty list instead of an error.
    if (body.length === 0)
      log(`no earlier messages in ${channel}: if it has any, allow Read Message History there`);
    return (body as IncomingMessage[]).toReversed(); // Discord lists the newest first
  }

  async function readTarget(message: IncomingMessage): Promise<IncomingMessage | null> {
    const reference = message.message_reference;
    if (message.type !== REPLY || reference?.message_id === undefined) return null;
    if ((reference.channel_id ?? message.channel_id) !== message.channel_id) return null;
    // Discord sends the message along; null means it was deleted.
    const target = message.referenced_message;
    // It leaves out what a thread's first entry points at, so that one is read again.
    const isBareStarter = target?.type === THREAD_STARTER && !target.referenced_message;
    if (target !== undefined && !isBareStarter) return target;
    const path = `/channels/${message.channel_id}/messages/${reference.message_id}`;
    return (await get(path)) as IncomingMessage;
  }

  function describe(items: readonly IncomingMessage[], targetId?: string): RecentMessage[] {
    const messages = items.flatMap((item) => {
      const described = toRecent(item, deps.botUserId(), deps.notesNotice);
      if (described === null) return [];
      // Compared before describing: a thread's first entry takes the id of the message it shows.
      return [item.id === targetId ? { ...described, isReplyTarget: true } : described];
    });
    return [...linkParts(messages)];
  }

  /** Offers the messages before a window. A window that was not full reached the start. */
  function before(
    channel: string,
    window: readonly IncomingMessage[],
    asked: number,
  ): Pick<RecentContext, "earlier"> {
    const first = window[0];
    if (first === undefined || window.length < asked) return {};
    const earlier = async (): Promise<RecentContext> => {
      const items = await readWindow(channel, first.id, EARLIER_MESSAGES);
      return { messages: describe(items), ...before(channel, items, EARLIER_MESSAGES) };
    };
    return { earlier };
  }

  return async function readRecent(message) {
    if (limit === 0) return undefined;
    let incomplete = false;
    const failed = (what: string) => (error: unknown) => {
      log(`could not read ${what}, answering without: ${reason(error)}`);
      incomplete = true;
      return undefined;
    };
    const [window = [], target] = await Promise.all([
      readWindow(message.channel_id, message.id).catch(
        failed(`recent messages in ${message.channel_id}`),
      ),
      readTarget(message).catch(failed(`the message ${message.id} replies to`)),
    ]);
    const older = target && !window.some(({ id }) => id === target.id) ? [target] : [];
    const messages = describe([...older, ...window], target?.id);
    if (target && !messages.some(({ isReplyTarget }) => isReplyTarget)) incomplete = true;
    return {
      messages,
      incomplete,
      ...before(message.channel_id, window, limit),
    };
  };
}
