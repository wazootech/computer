/**
 * Computer's runtime: the platform-agnostic core a bot is built from. Transports (Discord, ...)
 * admit messages and call an answerer; adapters supply the Agent and the stores.
 */
export type { Agent, AgentReply } from "./agent.ts";
export {
  createAnswerer,
  FORGET_FAILED,
  type AnswerDeps,
  type Ask,
  type Question,
  type SessionScope,
} from "./answer.ts";
export { MAX_EARLIER_READS } from "./earlier.ts";
export { createFileHistoryStore } from "./file-history.ts";
export {
  createFileMemoryStore,
  createFileSessionStore,
  isSafeId,
  type SessionStore,
} from "./file-stores.ts";
export {
  type Audience,
  type HistoryEntry,
  type HistoryQuery,
  type HistoryStore,
  mayShow,
  selectEntries,
} from "./history.ts";
export { createKeyedQueue } from "./keyed-queue.ts";
export {
  extractNotes,
  MAX_NOTES_CHARS,
  type MemoryStore,
  NOTES_NOTICE,
  shouldAnnounceNotes,
  splitMemory,
} from "./memory.ts";
export { createRateLimiter, limitMessage, type RateLimits, type Verdict } from "./rate-limit.ts";
export {
  MAX_RECENT_CHARS,
  MAX_REPLY_TARGET_CHARS,
  quoteRecent,
  type RecentContext,
  type RecentMessage,
} from "./recent.ts";
export {
  cleanName,
  type QuestionContext,
  type Speaker,
  speakerHeader,
  withSpeaker,
} from "./speaker.ts";
