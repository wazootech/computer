/** OP names the Gateway opcodes the client uses. */
export const OP = {
  dispatch: 0,
  heartbeat: 1,
  identify: 2,
  resume: 6,
  reconnect: 7,
  invalidSession: 9,
  hello: 10,
  ack: 11,
} as const;

/** GatewaySocket is the WebSocket surface the client needs. */
export interface GatewaySocket {
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code: number; reason: string }) => void) | null;
  onerror: ((event: unknown) => void) | null;
  send(data: string): void;
  close(code?: number, reason?: string): void;
}
/** SocketConstructor builds a GatewaySocket; tests pass a fake. */
export type SocketConstructor = new (url: string) => GatewaySocket;

/** Frame is one Gateway payload. */
export interface Frame {
  readonly op: number;
  readonly t?: string | null;
  readonly s?: number | null;
  readonly d?: unknown;
}

/** Ready is what the client reports once Discord accepts the session. */
export interface Ready {
  readonly userId: string;
  readonly username: string;
  readonly guildIds: readonly string[];
}
