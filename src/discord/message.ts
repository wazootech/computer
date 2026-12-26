/** Turns Discord messages into the runtime's platform-neutral recent messages. */
import { NOTES_NOTICE } from "../memory.ts";
import type { RecentMessage } from "../recent.ts";
import { REPLY, type IncomingMessage } from "./discord-policy.ts";

// Message types: a post, a reply, a slash command, a context menu command. Others are notices.
const WRITTEN = new Set([0, 19, 20, 23]);
/** THREAD_STARTER is the type of a thread's first entry. */
export const THREAD_STARTER = 21;

/** toRecent describes one message for the agent, or returns null when nobody wrote it. */
export function toRecent(
  message: IncomingMessage,
  botUserId: string,
  notesNotice = NOTES_NOTICE,
): RecentMessage | null {
  // A thread's first entry only points at the message the thread was started from.
  if (message.type === THREAD_STARTER && message.referenced_message)
    return toRecent(message.referenced_message, botUserId, notesNotice);
  const { author, content = "" } = message;
  if (author === undefined || !WRITTEN.has(message.type ?? 0)) return null;
  const self = author.id === botUserId;
  if (self && content === notesNotice) return null;
  const app = author.bot === true || message.webhook_id !== undefined;
  const text = content.replaceAll(`<@${botUserId}>`, "@you").replaceAll(`<@!${botUserId}>`, "@you");
  const replyToId = message.type === REPLY ? message.message_reference?.message_id : undefined;
  return {
    id: message.id,
    speaker: { id: author.id, platform: "discord", name: author.global_name ?? author.username },
    author: self ? "self" : app ? "app" : "person",
    text: text.trim() === "" ? "(no readable text, such as an attachment or embed)" : text,
    ...(replyToId === undefined ? {} : { replyToId }),
  };
}

/** linkParts marks every part of a long answer as a reply; Discord marks only the first part. */
export function linkParts(messages: readonly RecentMessage[]): readonly RecentMessage[] {
  let previous: RecentMessage | undefined;
  return messages.map((message) => {
    const replyToId = previous?.author === "self" ? previous.replyToId : undefined;
    const isPart = message.author === "self" && message.replyToId === undefined;
    previous = isPart && replyToId !== undefined ? { ...message, replyToId } : message;
    return previous;
  });
}
