/**
 * Close-code vocabulary for the hand-rolled Discord gateway.
 *
 * Discord's documented gateway close codes all sit in the 4000-4999 range, and
 * `4002` is Discord's *decode error*. The bridge's own local closes used the same
 * range, so a log line reading `close 4002` could be either Discord rejecting
 * something we sent or our own reaction to an invalid session, and neither the
 * code nor the reason told them apart. Local closes now live in a private-use range and
 * name themselves.
 */

import type { Ready, SocketConstructor } from "./gateway-types.ts";

/** LOCAL_CLOSE lists the close codes this process raises itself. Discord never sends these. */
export const LOCAL_CLOSE = {
  heartbeatUnacknowledged: 4900,
  reconnectRequested: 4901,
  invalidSession: 4902,
} as const;

const LOCAL_CLOSE_NAMES: Record<number, string> = {
  4900: "heartbeat not acknowledged",
  4901: "local: the gateway asked for a reconnect",
  4902: "local: invalid session",
};

const DISCORD_CLOSE_NAMES: Record<number, string> = {
  4000: "unknown error",
  4001: "unknown opcode",
  4002: "decode error",
  4003: "not authenticated",
  4004: "authentication failed",
  4005: "already authenticated",
  4007: "invalid seq",
  4008: "rate limited",
  4009: "session timed out",
  4010: "invalid shard",
  4011: "sharding required",
  4012: "invalid API version",
  4013: "invalid intent(s)",
  4014: "disallowed intent(s)",
};

/**
 * describeClose returns one unambiguous phrase for a close event, naming which side raised it.
 *
 * `4002` is Discord's decode error, so it must never read like the local
 * invalid-session close: everything Discord sends is labelled `Discord close`.
 */
export function describeClose(code: number, reason: string): string {
  const local = LOCAL_CLOSE_NAMES[code];
  if (local !== undefined) return `local close ${String(code)} (${local})`;
  const detail = reason.length > 0 ? ` (${reason})` : "";
  const discord = DISCORD_CLOSE_NAMES[code];
  if (discord !== undefined) return `Discord close ${String(code)} (${discord})${detail}`;
  if (code === 1000) return `transport close 1000 (normal)${detail}`;
  if (code === 1006) return "transport close 1006 (no close frame: the connection ended)";
  return `close ${String(code)}${detail}`;
}

/** isLocalClose is true when this process raised the close itself. */
export function isLocalClose(code: number): boolean {
  return LOCAL_CLOSE_NAMES[code] !== undefined;
}

/** findSocket returns the WebSocket constructor to use, or throws when the runtime has none. */
export function findSocket(override?: SocketConstructor): SocketConstructor {
  const found = override ?? (globalThis as { WebSocket?: SocketConstructor }).WebSocket;
  if (found === undefined) {
    throw new Error(
      "no global WebSocket in this runtime; the Discord transport needs a WebSocket client",
    );
  }
  return found;
}

/** platformName reports the runtime name for Discord's IDENTIFY payload. Workers have no process. */
export function platformName(): string {
  const host = globalThis as { process?: { platform?: string } };
  return host.process?.platform ?? "cloudflare";
}

/** ReadySession is a parsed READY event: what to report, and the session to resume later. */
export interface ReadySession {
  readonly ready: Ready;
  readonly session: { readonly id: string; readonly url: string } | null;
}

/** readReady parses a READY payload, falling back to the original URL for resumes. */
export function readReady(d: unknown, fallbackUrl: string): ReadySession {
  const payload = d as {
    session_id?: string;
    resume_gateway_url?: string;
    user?: { id: string; username?: string };
    guilds?: { id: string }[];
  } | null;
  const url = payload?.resume_gateway_url ?? fallbackUrl;
  return {
    ready: {
      userId: payload?.user?.id ?? "",
      username: payload?.user?.username ?? "(unknown)",
      guildIds: (payload?.guilds ?? []).map((guild) => guild.id),
    },
    session: payload?.session_id === undefined ? null : { id: payload.session_id, url },
  };
}

/** openLine is the log line for a socket that just opened. */
export function openLine(resuming: boolean, sequence: number | null): string {
  return resuming
    ? `gateway open (resume from seq ${String(sequence)})`
    : "gateway open (fresh identify)";
}

/** invalidLine is the log line for an INVALID_SESSION, noting a rejected resume. */
export function invalidLine(resumable: boolean, resumePending: boolean): string {
  const reply = resumePending ? ", in reply to our resume" : "";
  return `session invalidated by Discord (resumable=${String(resumable)})${reply}`;
}
