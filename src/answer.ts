/**
 * Turns one admitted question into one answer: loads the speaker's notes, asks the agent in that
 * person's session, and keeps the notes the agent returns. Transports call this; it knows nothing
 * about Discord, Zo, or any other platform.
 */
import type { Agent } from "./agent.ts";
import type { SessionStore } from "./file-stores.ts";
import { extractNotes, type MemoryStore, shouldAnnounceNotes, splitMemory } from "./memory.ts";
import { type Speaker, withSpeaker } from "./speaker.ts";

/** AnswerDeps is what an answerer needs. Leave out memory for a bot that keeps no notes. */
export interface AnswerDeps {
  readonly agent: Agent;
  readonly sessions: SessionStore;
  readonly memory?: MemoryStore;
  readonly log: (...parts: unknown[]) => void;
}

/** Question is one admitted message, ready for the agent. */
export interface Question {
  readonly text: string;
  /** Where it was asked, such as a channel id. One session per person per conversation. */
  readonly conversationId: string;
  readonly speaker: Speaker;
  /** Called once, after a person's first notes are saved, to tell them notes exist. */
  readonly announce?: () => Promise<void>;
}

/** Ask answers one question and returns the text the person should see. */
export type Ask = (question: Question) => Promise<string>;

const reason = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** createAnswerer builds the Ask function a transport calls for each admitted message. */
export function createAnswerer(deps: AnswerDeps): Ask {
  const { agent, sessions, memory, log } = deps;

  async function persist(q: Question, previous: string, next: string): Promise<void> {
    try {
      await memory?.save(q.speaker.id, next);
    } catch (error) {
      log(`could not save notes for ${q.speaker.id}: ${reason(error)}`);
      return;
    }
    if (q.announce !== undefined && shouldAnnounceNotes(previous, next)) {
      await q
        .announce()
        .catch((error: unknown) => log(`could not announce notes: ${reason(error)}`));
    }
  }

  return async function ask(q: Question): Promise<string> {
    const key = `agent:${agent.id}:${q.speaker.platform}:${q.conversationId}:${q.speaker.id}`;
    const notes = memory === undefined ? "" : await memory.load(q.speaker.id).catch(() => "");
    const answered = await agent.ask(withSpeaker(q.speaker, q.text, notes), sessions.get(key));
    sessions.set(key, answered.sessionId);
    const { visible, notes: updated } = splitMemory(answered.reply);
    if (memory === undefined) return visible;
    if (updated !== undefined) {
      void persist(q, notes, updated); // after the reply posts, so not awaited
    } else {
      // The reply skipped its notes block. Ask once more, off the critical path.
      void extractNotes(agent, { notes, question: q.text, reply: visible })
        .then((next) => (next === undefined ? undefined : persist(q, notes, next)))
        .catch((error: unknown) => log(`could not update notes: ${reason(error)}`));
    }
    return visible;
  };
}
