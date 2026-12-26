/**
 * A minimal Discord Gateway client: identify, heartbeat, resume, and reconnect with the backoff
 * rules in gateway-close.ts. It knows nothing about any one bot; it hands READY and MESSAGE_CREATE to
 * the caller. It uses only Web APIs, so it runs on Node and in a Durable Object.
 */
import {
  LOCAL_CLOSE,
  describeClose,
  findSocket,
  invalidLine,
  openLine,
  platformName,
} from "./discord-gateway.ts";
import { dispatchFrame } from "./gateway-dispatch.ts";
import { planClose } from "./gateway-close.ts";
import { createGatewayState } from "./gateway-state.ts";
import {
  OP,
  type Frame,
  type GatewaySocket,
  type Ready,
  type SocketConstructor,
} from "./gateway-types.ts";

export type { Ready, SocketConstructor };

/** GatewayOptions configures one Gateway connection. */
export interface GatewayOptions {
  readonly token: string;
  readonly intents: number;
  readonly url: string;
  readonly log: (...parts: unknown[]) => void;
  readonly onReady: (ready: Ready) => void;
  /** Called after a new session replaces a lost one: messages since then may be missing. */
  readonly onGap?: (since: number) => void;
  readonly onMessage: (message: unknown) => void;
  readonly socket?: SocketConstructor;
  /** Sent as the IDENTIFY os value. Defaults to the host platform, or "cloudflare" without one. */
  readonly platform?: string;
}

/** startGateway connects, keeps the session alive across reconnects, and returns a stop function. */
export function startGateway(options: GatewayOptions): () => void {
  const Socket = findSocket(options.socket);
  const { log } = options;
  const state = createGatewayState();

  function stopHeartbeat(): void {
    if (state.heartbeat !== null) clearInterval(state.heartbeat);
    state.heartbeat = null;
  }
  function send(socket: GatewaySocket, op: number, d: unknown): void {
    socket.send(JSON.stringify({ op, d }));
  }

  function onHello(socket: GatewaySocket, frame: Frame): void {
    const interval =
      (frame.d as { heartbeat_interval?: number } | null)?.heartbeat_interval ?? 41_250;
    if (state.session === null) {
      const properties = {
        os: options.platform ?? platformName(),
        browser: "computer",
        device: "computer",
      };
      send(socket, OP.identify, { token: options.token, intents: options.intents, properties });
    } else {
      state.resumePending = true;
      send(socket, OP.resume, {
        token: options.token,
        session_id: state.session.id,
        seq: state.sequence,
      });
    }
    stopHeartbeat();
    state.acked = true;
    state.heartbeat = setInterval(() => {
      if (!state.acked)
        return closeSocket(
          socket,
          LOCAL_CLOSE.heartbeatUnacknowledged,
          "local: heartbeat not acknowledged",
        );
      state.acked = false;
      send(socket, OP.heartbeat, state.sequence);
    }, interval);
  }

  function closeSocket(socket: GatewaySocket, code: number, reason: string): void {
    stopHeartbeat();
    socket.close(code, reason);
  }

  function connect(): void {
    if (state.stopped) return;
    const socket = new Socket(state.session?.url ?? options.url);
    socket.onopen = () => log(openLine(state.session !== null, state.sequence));
    socket.onmessage = (event) => {
      let frame: Frame;
      try {
        frame = JSON.parse(String(event.data)) as Frame;
      } catch {
        return;
      }
      state.heardAt = Date.now();
      if (typeof frame.s === "number") state.sequence = frame.s;
      if (frame.op === OP.hello) onHello(socket, frame);
      else if (frame.op === OP.ack) state.acked = true;
      else if (frame.op === OP.heartbeat) send(socket, OP.heartbeat, state.sequence);
      else if (frame.op === OP.reconnect)
        closeSocket(socket, LOCAL_CLOSE.reconnectRequested, "local: reconnect requested");
      else if (frame.op === OP.invalidSession) {
        log(invalidLine(frame.d === true, state.resumePending));
        state.resumePending = false;
        if (frame.d !== true) {
          // Discord can end a live session too, and nothing would replay what comes next.
          if (state.session !== null) state.quietSince ??= state.heardAt;
          state.session = null;
          state.sequence = null;
        }
        closeSocket(socket, LOCAL_CLOSE.invalidSession, "local: invalid session");
      } else if (frame.op === OP.dispatch)
        dispatchFrame(frame, {
          url: options.url,
          state,
          log,
          onReady: options.onReady,
          onGap: options.onGap,
          onMessage: options.onMessage,
        });
    };
    socket.onerror = (event) => log(`gateway socket error: ${String(event)}`);
    socket.onclose = (event) => {
      state.resumePending = false;
      stopHeartbeat();
      if (state.stopped) return;
      // Later failed attempts are part of the same gap. Before a first session there is none.
      if (state.session !== null) state.quietSince ??= state.heardAt;
      state.attempts += 1;
      const plan = planClose(event.code, state.attempts);
      if (plan.dropSession) {
        state.session = null;
        state.sequence = null;
      }
      const described = describeClose(event.code, event.reason);
      log(plan.hint === undefined ? described : `${described}: ${plan.hint}`);
      log(`reconnecting in ${String(Math.round(plan.delayMs / 1000))}s`);
      setTimeout(connect, plan.delayMs);
    };
  }

  connect();
  return () => {
    state.stopped = true;
    stopHeartbeat();
  };
}
