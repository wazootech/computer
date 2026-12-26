/**
 * Dispatch handling for the Gateway client. It is separate from the socket loop so the
 * connection file stays reviewable: this module only interprets frames and mutates session state.
 */
import { readReady } from "./discord-gateway.ts";
import type { GatewayState } from "./gateway-state.ts";
import type { Frame, Ready } from "./gateway-types.ts";

/** DispatchDeps is what a dispatch frame needs to update the client. */
export interface DispatchDeps {
  readonly url: string;
  readonly state: GatewayState;
  readonly log: (...parts: unknown[]) => void;
  readonly onReady: (ready: Ready) => void;
  readonly onGap?: (since: number) => void;
  readonly onMessage: (message: unknown) => void;
}

/** dispatchFrame handles one READY, RESUMED or MESSAGE_CREATE frame. */
export function dispatchFrame(frame: Frame, deps: DispatchDeps): void {
  const { state, log } = deps;
  if (frame.t === "READY") {
    if (state.resumePending)
      log(
        "the resume was rejected: Discord answered READY instead of RESUMED, so a fresh session is identifying",
      );
    state.resumePending = false;
    const parsed = readReady(frame.d, deps.url);
    state.session = parsed.session;
    state.attempts = 0;
    deps.onReady(parsed.ready);
    if (state.quietSince !== null) deps.onGap?.(state.quietSince);
    state.quietSince = null;
  } else if (frame.t === "RESUMED") {
    state.resumePending = false;
    state.attempts = 0;
    state.quietSince = null;
    log("session resumed");
  } else if (frame.t === "MESSAGE_CREATE") {
    deps.onMessage(frame.d);
  }
}
