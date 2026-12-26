/**
 * Turns one admitted question into one answer: loads the speaker's notes, asks the agent in that
 * person's session, and keeps the notes the agent returns. Transports call this; it knows nothing
 * about Discord, Zo, or any other platform.
 */
import type { Agent } from "./agent.ts";
import { readBack, splitEarlier } from "./earlier.ts";
import type { SessionStore } from "./file-stores.ts";
import { type Audience, type HistoryStore, splitHistory } from "./history.ts";
import { createHistoryTurns } from "./history-turn.ts";
import { createKeyedQueue } from "./keyed-queue.ts";
import { extractNotes, type MemoryStore, shouldAnnounceNotes, splitMemory } from "./memory.ts";
import { quoteRecent, type RecentContext } from "./recent.ts";
import { createSessionViews } from "./session-view.ts";
import { type Speaker, withSpeaker } from "./speaker.ts";

/**
 * SessionScope says who shares an agent session. "person" keeps one per person per conversation.
 * "conversation" keeps one for everyone there, and turns per-person notes off, because a shared
 * session would carry one person's notes into the next person's turn.
 */
export type SessionScope = "person" | "conversation";

/** AnswerDeps is what an answerer needs. Leave out memory for a bot that keeps no notes. */
export interface AnswerDeps {
  readonly agent: Agent;
  readonly sessions: SessionStore;
  readonly memory?: MemoryStore;
  /** Past conversations with each person. Leave it out for a bot that keeps no history. */
  readonly history?: HistoryStore;
  /** Defaults to "person". With "conversation", memory and history are never read or written. */
  readonly sessionScope?: SessionScope;
  readonly log: (...parts: unknown[]) => void;
}

/** Question is one admitted message, ready for the agent. */
export interface Question {
  readonly text: string;
  /** Where it was asked, such as a channel id. Sessions never cross conversations. */
  readonly conversationId: string;
  readonly speaker: Speaker;
  /** Says who can read the conversation; asked only when history is written. Defaults to "private". */
  readonly readAudience?: () => Promise<Audience>;
  /** A link to this message, kept with its history entry. */
  readonly link?: string;
  /** The transport's id for this message, so later turns know this session has seen it. */
  readonly messageId?: string;
  /** Earlier messages from the same conversation, shown to the agent as data. Omit when off. */
  readonly recent?: RecentContext;
  /** Called once, after a person's first notes are saved, to tell them notes exist. */
  readonly announce?: () => Promise<void>;
}

/** Ask answers one question and returns the text the person should see. */
export type Ask = (question: Question) => Promise<string>;

const reason = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/** FORGET_FAILED replaces the agent's reply when its promise to forget could not be kept. */
export const FORGET_FAILED = "I could not erase what I keep about you. Please ask me again later.";

/** createAnswerer builds the Ask function a transport calls for each admitted message. */
export function createAnswerer(deps: AnswerDeps): Ask {
  const { agent, sessions, log } = deps;
  const shared = deps.sessionScope === "conversation";
  const memory = shared ? undefined : deps.memory;
  const history = shared ? undefined : deps.history;
  const past = history && createHistoryTurns(history, log);
  const views = createSessionViews();
  const queue = createKeyedQueue();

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

  /** Returns the person's notes, or undefined when they exist but could not be read. */
  async function loadNotes(q: Question): Promise<string | undefined> {
    if (memory === undefined) return "";
    try {
      return await memory.load(q.speaker.id);
    } catch (error) {
      log(`could not load notes for ${q.speaker.id}, leaving them as they are: ${reason(error)}`);
      return undefined;
    }
  }

  /** Erases notes and history before the reply goes out, so the reply can be true. */
  async function forget(q: Question, visible: string): Promise<string> {
    try {
      await Promise.all([memory?.save(q.speaker.id, ""), history?.forget(q.speaker.id)]);
      return visible;
    } catch (error) {
      log(`could not forget ${q.speaker.id}: ${reason(error)}`);
      return FORGET_FAILED;
    }
  }

  function sessionKey(q: Question): string {
    const conversation = `agent:${agent.id}:${q.speaker.platform}:${q.conversationId}`;
    // The prefix keeps a shared session apart from every per-person one, whatever the ids are.
    return shared ? `shared:${conversation}` : `${conversation}:${q.speaker.id}`;
  }

  async function answer(q: Question, key: string): Promise<string> {
    const loaded = await loadNotes(q);
    const notes = loaded ?? "";
    const recent = q.recent?.messages ?? [];
    const turn = { key, sessionId: sessions.get(key), messageId: q.messageId, recent };
    const quoted = q.recent && quoteRecent({ ...q.recent, messages: views.unseen(turn) });
    const context = {
      notes,
      notesUnreadable: loaded === undefined,
      shared,
      history: await past?.recent(q),
      recent: quoted,
    };
    let answered = await agent.ask(withSpeaker(q.speaker, q.text, context), turn.sessionId);
    const search = async (): Promise<boolean> => {
      const found = await past?.lookUp(q, answered.reply);
      if (found !== undefined) answered = await agent.ask(found, answered.sessionId);
      return found !== undefined;
    };
    const searched = await search();
    answered = await readBack(agent, answered, q.recent, log);
    if (!searched) await search();
    sessions.set(key, answered.sessionId);
    views.record(turn, answered.sessionId);
    const split = past && splitHistory(answered.reply);
    const { visible, notes: updated } = splitMemory(
      splitEarlier(split?.visible ?? answered.reply).visible,
    );
    // An empty notes block is how an agent says the person asked to be forgotten.
    if (updated === "") return forget(q, visible);
    void past?.record(q, split?.summary);
    // Saving now would replace notes nobody could read.
    if (memory === undefined || loaded === undefined) return visible;
    if (updated !== undefined) {
      void persist(q, notes, updated); // after the reply posts, so not awaited
    } else {
      // The reply skipped its notes block. Ask once more, off the critical path.
      void extractNotes(agent, { notes, question: q.text, reply: visible })
        .then((next) => (next === undefined ? undefined : persist(q, notes, next)))
        .catch((error: unknown) => log(`could not update notes: ${reason(error)}`));
    }
    return visible;
  }

  return function ask(q) {
    // One turn at a time per session: a shared one gets questions from several people at once.
    const key = sessionKey(q);
    return queue.run(key, () => answer(q, key));
  };
}
