/**
 * Computer's runtime: the platform-agnostic core a bot is built from. Transports (Discord, ...)
 * admit messages and call an answerer; adapters supply the Agent and the stores.
 */
export type { Agent, AgentReply } from "./agent.ts";
export { createAnswerer, type AnswerDeps, type Ask, type Question } from "./answer.ts";
export {
  createFileMemoryStore,
  createFileSessionStore,
  isSafeId,
  type SessionStore,
} from "./file-stores.ts";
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
export { cleanName, type Speaker, speakerHeader, withSpeaker } from "./speaker.ts";
