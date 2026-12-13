/** ClosePlan is what the Gateway client does after a socket closes: how long to wait, and whether the session is gone. */
export interface ClosePlan {
  readonly delayMs: number;
  /** True when the next connection must identify fresh instead of resuming. */
  readonly dropSession: boolean;
  /** A one-line explanation worth logging, for closes an operator must act on. */
  readonly hint?: string;
}

const MIN_BACKOFF_MS = 1_000;
const MAX_BACKOFF_MS = 5 * 60_000;

/** planClose decides how to react to a close code. */
export function planClose(
  code: number,
  attempts: number,
  random: () => number = Math.random,
): ClosePlan {
  if (code === 4014) {
    return {
      delayMs: MAX_BACKOFF_MS,
      dropSession: false,
      hint: "disallowed intents: enable Message Content Intent for the bot application (Developer Portal -> Bot -> Privileged Gateway Intents); it connects on the next attempt",
    };
  }
  if (code === 4004) {
    return {
      delayMs: MAX_BACKOFF_MS,
      dropSession: false,
      hint: "authentication failed: the bot token is wrong or was reset",
    };
  }
  if (code === 4013) {
    return {
      delayMs: MAX_BACKOFF_MS,
      dropSession: false,
      hint: "invalid intents: the requested intent bits are not valid for this application",
    };
  }
  if (code === 4010 || code === 4011) {
    return {
      delayMs: MIN_BACKOFF_MS,
      dropSession: true,
      hint: "sharding must not be changed while resuming",
    };
  }
  const dropSession = code === 4007 || code === 4008 || code === 4009;
  const backoff = Math.min(MAX_BACKOFF_MS, MIN_BACKOFF_MS * 2 ** Math.max(0, attempts - 1));
  return { delayMs: backoff / 2 + random() * (backoff / 2), dropSession };
}
