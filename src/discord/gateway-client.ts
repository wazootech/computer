/**
 * A minimal Discord Gateway client: identify, heartbeat, resume, and reconnect with the backoff
 * rules in gateway-close.ts. It knows nothing about any one bot; it hands READY and MESSAGE_CREATE to
 * the caller.
 */
import {
  LOCAL_CLOSE,
  describeClose,
  findSocket,
  invalidLine,
  openLine,
  readReady,
} from "./discord-gateway.ts";
import { planClose } from "./gateway-close.ts";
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
  readonly onMessage: (message: unknown) => void;
  readonly socket?: SocketConstructor;
}

/** startGateway connects, keeps the session alive across reconnects, and returns a stop function. */
export function startGateway(options: GatewayOptions): () => void {
  const Socket = findSocket(options.socket);
  const { log } = options;
  let session: { id: string; url: string } | null = null;
  let sequence: number | null = null;
  let heartbeat: ReturnType<typeof setInterval> | null = null;
  let acked = true;
  let attempts = 0;
  let stopped = false;
  /** True between a RESUME and its outcome, so a rejected resume is never silent. */
  let resumePending = false;

  const stopHeartbeat = (): void => {
    if (heartbeat !== null) clearInterval(heartbeat);
    heartbeat = null;
  };
  const send = (socket: GatewaySocket, op: number, d: unknown): void =>
    socket.send(JSON.stringify({ op, d }));

  function connect(): void {
    if (stopped) return;
    const socket = new Socket(session?.url ?? options.url);
    socket.onopen = () => log(openLine(session !== null, sequence));

    const close = (code: number, reason: string): void => {
      stopHeartbeat();
      socket.close(code, reason);
    };

    socket.onmessage = (event) => {
      let frame: Frame;
      try {
        frame = JSON.parse(String(event.data)) as Frame;
      } catch {
        return;
      }
      if (typeof frame.s === "number") sequence = frame.s;
      if (frame.op === OP.hello) {
        const interval =
          (frame.d as { heartbeat_interval?: number } | null)?.heartbeat_interval ?? 41_250;
        if (session === null) {
          const properties = { os: process.platform, browser: "computer", device: "computer" };
          send(socket, OP.identify, { token: options.token, intents: options.intents, properties });
        } else {
          resumePending = true;
          send(socket, OP.resume, { token: options.token, session_id: session.id, seq: sequence });
        }
        stopHeartbeat();
        acked = true;
        heartbeat = setInterval(() => {
          if (!acked)
            return close(LOCAL_CLOSE.heartbeatUnacknowledged, "local: heartbeat not acknowledged");
          acked = false;
          send(socket, OP.heartbeat, sequence);
        }, interval);
      } else if (frame.op === OP.ack) {
        acked = true;
      } else if (frame.op === OP.heartbeat) {
        send(socket, OP.heartbeat, sequence);
      } else if (frame.op === OP.reconnect) {
        close(LOCAL_CLOSE.reconnectRequested, "local: reconnect requested");
      } else if (frame.op === OP.invalidSession) {
        log(invalidLine(frame.d === true, resumePending));
        resumePending = false;
        if (frame.d !== true) {
          session = null;
          sequence = null;
        }
        close(LOCAL_CLOSE.invalidSession, "local: invalid session");
      } else if (frame.op === OP.dispatch) dispatch(frame);
    };

    socket.onerror = (event) => log(`gateway socket error: ${String(event)}`);
    socket.onclose = (event) => {
      resumePending = false;
      stopHeartbeat();
      if (stopped) return;
      attempts += 1;
      const plan = planClose(event.code, attempts);
      if (plan.dropSession) {
        session = null;
        sequence = null;
      }
      const described = describeClose(event.code, event.reason);
      log(plan.hint === undefined ? described : `${described}: ${plan.hint}`);
      log(`reconnecting in ${String(Math.round(plan.delayMs / 1000))}s`);
      setTimeout(connect, plan.delayMs);
    };
  }

  function dispatch(frame: Frame): void {
    if (frame.t === "READY") {
      if (resumePending)
        log(
          "the resume was rejected: Discord answered READY instead of RESUMED, so a fresh session is identifying",
        );
      resumePending = false;
      const parsed = readReady(frame.d, options.url);
      session = parsed.session;
      attempts = 0;
      options.onReady(parsed.ready);
    } else if (frame.t === "RESUMED") {
      resumePending = false;
      attempts = 0;
      log("session resumed");
    } else if (frame.t === "MESSAGE_CREATE") {
      options.onMessage(frame.d);
    }
  }

  connect();
  return () => {
    stopped = true;
    stopHeartbeat();
  };
}
