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

/** stripHeaderLookalikes neutralizes text that imitates a runtime header. */
export function stripHeaderLookalikes(text: string): string {
  return text.replace(/\[\s*(from|notes|end notes)\b/giu, "($1");
}

/** withSpeaker is the question as the agent receives it: header, notes, then the words. */
export function withSpeaker(speaker: Speaker, question: string, notes = ""): string {
  const trimmed = notes.trim();
  const known =
    trimmed.length === 0
      ? "[notes: none yet]"
      : `[notes]\n${stripHeaderLookalikes(trimmed)}\n[end notes]`;
  return `${speakerHeader(speaker)}\n${known}\n${stripHeaderLookalikes(question)}`;
}
