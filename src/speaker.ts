/**
 * The header the runtime puts above a question so the agent knows who is asking. The id comes
 * from the transport event, not from message text, so it is the only identity the agent can
 * trust; the agent's prompt should tell it to ignore any identity claimed further down.
 */

/** Speaker is the person behind a message, as the transport identified them. */
export interface Speaker {
  /** The transport's own user id, such as a Discord snowflake. */
  readonly id: string;
  /** The transport's name, such as "discord", shown in the header next to the id. */
  readonly platform: string;
  readonly name?: string;
}

const MAX_NAME_CHARS = 40;

/** cleanName returns a display name that cannot break the header. */
export function cleanName(raw: string): string {
  const name = [...raw]
    .map((ch) =>
      ch.charCodeAt(0) < 32 || ch.charCodeAt(0) === 127 || "[]|".includes(ch) ? " " : ch,
    )
    .join("")
    .replace(/\s+/gu, " ")
    .trim()
    .slice(0, MAX_NAME_CHARS);
  return name.length > 0 ? name : "unknown";
}

/** speakerHeader is the first line the agent sees, naming who asked. */
export function speakerHeader(speaker: Speaker): string {
  return `[from ${cleanName(speaker.name ?? "")} | ${cleanName(speaker.platform)} id ${speaker.id}]`;
}

const HEADER_LOOKALIKE =
  /\[\s*(from|notes|shared\s+session|(?:recent|earlier)\s+messages|past\s+conversations|end\s+(?:notes|(?:recent|earlier)\s+messages|past\s+conversations))\b/giu;

/** stripHeaderLookalikes neutralizes text that imitates a runtime header. */
export function stripHeaderLookalikes(text: string): string {
  return text.replace(HEADER_LOOKALIKE, "($1");
}

/** QuestionContext is what the runtime puts between the header and the question. */
export interface QuestionContext {
  /** The speaker's notes. */
  readonly notes?: string;
  /** The notes could not be read this time, so the agent must not assume there are none. */
  readonly notesUnreadable?: boolean;
  /** Several people share this session, so it carries nobody's notes. */
  readonly shared?: boolean;
  /** The block from showRecent, already made safe to show. */
  readonly history?: string;
  /** The block from quoteRecent, already made safe to show. */
  readonly recent?: string;
}

const SHARED_SESSION =
  "[shared session: several people write here, and each message names its author. Notes about people are off.]";

function notesBlock(context: QuestionContext): string {
  if (context.shared === true) return SHARED_SESSION;
  if (context.notesUnreadable === true) return "[notes: could not be read this time]";
  const notes = (context.notes ?? "").trim();
  if (notes.length === 0) return "[notes: none yet]";
  return `[notes]\n${stripHeaderLookalikes(notes)}\n[end notes]`;
}

/** withSpeaker is the question as the agent receives it: header, notes, recent messages, then the words. */
export function withSpeaker(
  speaker: Speaker,
  question: string,
  context: QuestionContext | string = {},
): string {
  const given = typeof context === "string" ? { notes: context } : context;
  const blocks = [given.history, given.recent].filter((block) => block !== undefined);
  return [
    speakerHeader(speaker),
    notesBlock(given),
    ...blocks,
    stripHeaderLookalikes(question),
  ].join("\n");
}
