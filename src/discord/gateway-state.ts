/** GatewaySession is what Discord gives us to resume a dropped connection. */
export interface GatewaySession {
  readonly id: string;
  readonly url: string;
}

/** GatewayState is the mutable state of one Gateway client and its reconnects. */
export interface GatewayState {
  session: GatewaySession | null;
  sequence: number | null;
  heartbeat: ReturnType<typeof setInterval> | null;
  acked: boolean;
  attempts: number;
  stopped: boolean;
  resumePending: boolean;
}

/** createGatewayState returns the initial state for a new Gateway client. */
export function createGatewayState(): GatewayState {
  return {
    session: null,
    sequence: null,
    heartbeat: null,
    acked: true,
    attempts: 0,
    stopped: false,
    resumePending: false,
  };
}
