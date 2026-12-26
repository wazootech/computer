/**
 * Per-person notes, owned by the runtime rather than the agent. The runtime loads the notes for
 * the speaker id the transport reported, shows them to the agent, and saves whatever replacement
 * the agent returns in a <memory> block, for that same id. A person cannot reach anyone else's
 * notes by claiming another identity. Where notes live is up to the MemoryStore.
 */
import type { Agent } from "./agent.ts";

/** MemoryStore keeps one short text of notes per person. */
export interface MemoryStore {
  /** Returns the notes, or "" when there are none. Rejects when they could not be read. */
  load(personId: string): Promise<string>;
  save(personId: string, notes: string): Promise<void>;
}

/** MAX_NOTES_CHARS caps notes so they cannot crowd out the question. */
export const MAX_NOTES_CHARS = 2000;
// The model sometimes puts stray spaces inside the tags ("< memory >"), so allow them.
const NOTES_TAG = /<\s*memory\s*>([\s\S]*?)<\s*\/\s*memory\s*>/giu;

/** MemorySplit is a reply with its <memory> block taken out. */
export interface MemorySplit {
  readonly visible: string;
  /** The replacement notes, or undefined when the reply carried no <memory> block. */
  readonly notes: string | undefined;
}

/** splitMemory separates the reply the person sees from the notes the agent wants kept. */
export function splitMemory(reply: string): MemorySplit {
  const last = [...reply.matchAll(NOTES_TAG)].at(-1);
  return {
    visible: reply.replace(NOTES_TAG, "").trim(),
    notes: last === undefined ? undefined : (last[1] ?? "").trim(),
  };
}

/** Exchange is one question and answer, with the notes the agent saw. */
export interface Exchange {
  readonly notes: string;
  readonly question: string;
  readonly reply: string;
}

const EXTRACT_PROMPT = [
  "[notes update task]",
  "Do not answer the person. Decide whether this exchange taught you anything durable that is worth remembering about them, following your rules for remembering people.",
  "Reply with only <memory>the complete updated notes</memory>, or only <memory>UNCHANGED</memory> when nothing should change.",
];

/**
 * extractNotes asks the agent once more, in a fresh session, what to remember, because a reply
 * sometimes skips its <memory> block. Returns the new notes, or undefined when nothing changes.
 */
export async function extractNotes(agent: Agent, exchange: Exchange): Promise<string | undefined> {
  const text = [
    ...EXTRACT_PROMPT,
    "",
    "Current notes:",
    exchange.notes.trim() || "(none)",
    "",
    "Their message:",
    exchange.question,
    "",
    "Your reply:",
    exchange.reply,
  ].join("\n");
  const { notes } = splitMemory((await agent.ask(text)).reply);
  if (notes === undefined || notes === "" || notes.toUpperCase() === "UNCHANGED") return undefined;
  return notes.trim() === exchange.notes.trim() ? undefined : notes;
}

/** NOTES_NOTICE is what the runtime tells a person the first time it keeps notes about them. */
export const NOTES_NOTICE =
  "I saved a short note about you to help next time. Ask me to forget you anytime.";

/** shouldAnnounceNotes is true when a person goes from no notes to some notes. */
export function shouldAnnounceNotes(previous: string, next: string): boolean {
  return previous.trim().length === 0 && next.trim().length > 0;
}
