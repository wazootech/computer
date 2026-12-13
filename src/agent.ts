/**
 * The model side of a bot. The runtime never talks to a model or a host platform directly: an
 * adapter wraps whatever runs the agent (a hosted agent API, a local model, a test double) behind
 * this one interface.
 */

/** AgentReply is one answer from an agent and the session it belongs to. */
export interface AgentReply {
  readonly reply: string;
  /** Pass back on the next turn to continue the same conversation. */
  readonly sessionId: string;
}

/** Agent is anything that can answer one message, optionally inside an existing session. */
export interface Agent {
  /** A stable name for this agent. Session keys include it, so a replacement agent starts fresh. */
  readonly id: string;
  ask(text: string, sessionId?: string): Promise<AgentReply>;
}
