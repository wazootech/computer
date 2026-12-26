/** The few lines the transport itself says. A bot with its own voice can replace any of them. */
import { NOTES_NOTICE } from "../memory.ts";
import { limitMessage } from "../rate-limit.ts";

/** Wording is what the bot posts without asking the agent. */
export interface Wording {
  /** Posted when the agent returns nothing. */
  readonly emptyAnswer: string;
  /** Posted when the agent failed or took too long. It may have done part of the work. */
  readonly failedAnswer: string;
  /** Posted once, after a person's first notes are saved. */
  readonly notesNotice: string;
  /** Posted when a person asks again too soon. */
  readonly tooSoon: string;
  /** Posted when a person used up their questions for the hour. */
  readonly personLimit: string;
  /** Posted when everyone together did. */
  readonly totalLimit: string;
}

/** DEFAULT_WORDING is used for every line a bot does not set. */
export const DEFAULT_WORDING: Wording = {
  emptyAnswer: "(no answer)",
  failedAnswer: "Something went wrong. I may have done part of it, so check before you ask again.",
  notesNotice: NOTES_NOTICE,
  tooSoon: limitMessage("gap"),
  personLimit: limitMessage("person"),
  totalLimit: limitMessage("total"),
};

/** LIMIT_LINES says which line goes with each reason for refusing a question. */
export const LIMIT_LINES = { gap: "tooSoon", person: "personLimit", total: "totalLimit" } as const;
