/**
 * A dependency-free client for the Zo System API, enough to run one agent. Every call goes to
 * `POST /zo-system-api/v1/invoke` with a short-lived bearer token from a service account.
 */
import type { Agent } from "../agent.ts";
import { callError, createTokenSource, type ZoAgentCredentials } from "./zo-auth.ts";
import { type HistoryItem, replyFromHistory, turnOf } from "./zo-history.ts";

export { replyFromHistory };
export type { ZoAgentCredentials };

const DEFAULT_API = "https://api.zo.computer/zo-system-api";
const POLL_MS = 2_000;
const TURN_TIMEOUT_MS = 180_000;
const MAX_PAGES = 10;
const MAX_READS = 3;

/** ZoClient calls Zo actions and runs one agent turn at a time. */
export interface ZoClient {
  call<T = unknown>(action: string, input: object, query?: object): Promise<T>;
  /** Sends one message to an agent and returns its reply and the session to continue. */
  ask(
    agentId: string,
    text: string,
    sessionId?: string,
  ): Promise<{ reply: string; sessionId: string }>;
}

interface SessionRow {
  readonly last_turn_ended_at?: string | null;
}

/** createZoClient returns a client for one Zo workspace. */
export function createZoClient(credentials: ZoAgentCredentials): ZoClient {
  const doFetch = credentials.fetch ?? fetch;
  const sleep = credentials.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = credentials.now ?? Date.now;
  const apiBase = (credentials.apiBase ?? DEFAULT_API).replace(/\/+$/u, "");
  const tokens = createTokenSource(credentials, apiBase);

  async function call<T>(action: string, input: object, query?: object, retried = false) {
    const response = await doFetch(`${apiBase}/v1/invoke`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${await tokens.get()}`,
        "content-type": "application/json",
        "zo-workspace-id": credentials.workspaceId,
      },
      body: JSON.stringify({ action, input, options: { version: 1, ...(query ? { query } : {}) } }),
    });
    const body = (await response.json().catch(() => ({}))) as {
      result?: T;
      error?: { code?: string };
    };
    // A grant changed since the token was minted, so the token is stale: mint one and retry once.
    if (response.status === 409 && body.error?.code === "authorization_changed" && !retried) {
      tokens.reset();
      return call<T>(action, input, query, true);
    }
    if (!response.ok) throw callError(action, response.status, body.error?.code ?? "unknown");
    return body.result as T;
  }

  /** Returns the items of the turn that read a message, newest first, or none before it starts. */
  async function readTurn(sessionId: string, messageId: string): Promise<readonly HistoryItem[]> {
    const items: HistoryItem[] = [];
    let cursor: string | null | undefined;
    // A turn with many tool calls can fill a page, which leaves its message on a later one.
    for (let page = 0; page < MAX_PAGES; page += 1) {
      const history = await call<{ items: readonly HistoryItem[]; next_cursor?: string | null }>(
        "zo.agent_session.history",
        { session_id: sessionId },
        cursor ? { cursor } : undefined,
      );
      // Items that arrive between two pages can push some onto both.
      const known = new Set(items.map(({ seq }) => seq));
      items.push(...history.items.filter(({ seq }) => seq === undefined || !known.has(seq)));
      const turn = turnOf(items, messageId);
      if (turn !== undefined) return items.filter((item) => item.turn_id === turn);
      cursor = history.next_cursor;
      if (!cursor) break;
    }
    return [];
  }

  async function ask(agentId: string, text: string, sessionId?: string) {
    const sent = await call<{ session_id: string; message_id: string }>("zo.agent.send", {
      agent_id: agentId,
      content: [{ type: "text", text }],
      // By default a message joins a turn that is still running, such as one that timed out here.
      priority: "queue",
      ...(sessionId === undefined ? {} : { session_id: sessionId }),
    });
    let since = now();
    let latest: string | undefined;
    let reads = 0;
    while (now() - since < TURN_TIMEOUT_MS) {
      await sleep(POLL_MS);
      const { last_turn_ended_at: ended } = await call<SessionRow>("zo.agent_session.get", {
        session_id: sent.session_id,
      });
      if (!ended) continue;
      if (ended !== latest) {
        latest = ended;
        reads = 0;
        since = now(); // the turn ahead of this one is over, so this one gets its full time
      }
      // Read again a few times, in case the history is slower to show the end than the session.
      if (reads === MAX_READS) continue;
      reads += 1;
      // The turn that ended may be an older one, so look for the one that read this message.
      const turn = await readTurn(sent.session_id, sent.message_id);
      const end = turn.find((item) => item.kind === "turn_ended");
      if (end === undefined) continue;
      if (end.outcome !== "completed")
        throw callError("zo.agent turn", 0, end.outcome ?? "unknown");
      return { reply: replyFromHistory(turn), sessionId: sent.session_id };
    }
    throw callError("zo.agent turn", 0, "timed_out");
  }

  return { call, ask };
}

/** createZoAgent adapts one Zo agent to the runtime's Agent interface. */
export function createZoAgent(client: ZoClient, agentId: string): Agent {
  return { id: agentId, ask: (text, sessionId) => client.ask(agentId, text, sessionId) };
}

/** credentialsFromEnv reads a service account from ZO_* variables, or returns null. */
export function credentialsFromEnv(
  env: Record<string, string | undefined>,
): ZoAgentCredentials | null {
  const workspaceId = env.ZO_WORKSPACE_ID?.trim() ?? "";
  const clientId = env.ZO_SYSTEM_API_CLIENT_ID?.trim() ?? "";
  const clientSecret = env.ZO_SYSTEM_API_CLIENT_SECRET?.trim() ?? "";
  if (workspaceId === "" || clientId === "" || clientSecret === "") return null;
  return { workspaceId, clientId, clientSecret };
}
