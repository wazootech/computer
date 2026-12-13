import assert from "node:assert/strict";
import { test } from "node:test";

import {
  createZoAgent,
  createZoClient,
  credentialsFromEnv,
  replyFromHistory,
  type ZoClient,
} from "../../src/zo/zo-agent.ts";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

test("reads the newest turn's reply from session history, oldest chunk first", () => {
  const items = [
    { kind: "turn_ended", turn_id: "t2" },
    {
      kind: "response",
      turn_id: "t2",
      updates: [{ sessionUpdate: "agent_message_chunk", content: { text: "b" } }],
    },
    {
      kind: "response",
      turn_id: "t2",
      updates: [{ sessionUpdate: "agent_message_chunk", content: { text: "a" } }],
    },
    {
      kind: "response",
      turn_id: "t1",
      updates: [{ sessionUpdate: "agent_message_chunk", content: { text: "old" } }],
    },
  ];
  assert.equal(replyFromHistory(items), "ab");
  assert.equal(replyFromHistory([]), "");
});

test("asks an agent: sends, waits for the turn to end, returns reply and session", async () => {
  const seen: { action: string; workspace: string | null; auth: string | null }[] = [];
  let polls = 0;
  const fakeFetch = (async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).endsWith("/oauth/token")) return json({ access_token: "tok" });
    const headers = init?.headers as Record<string, string>;
    const { action } = JSON.parse(String(init?.body)) as { action: string };
    seen.push({
      action,
      workspace: headers["zo-workspace-id"] ?? null,
      auth: headers.authorization ?? null,
    });
    if (action === "zo.agent.send") return json({ result: { session_id: "s1", message_id: "m1" } });
    if (action === "zo.agent_session.get") {
      polls += 1;
      return json({
        result:
          polls < 2
            ? { last_turn_ended_at: null }
            : {
                last_turn_ended_at: new Date(1_000_000).toISOString(),
                last_turn_outcome: "completed",
              },
      });
    }
    return json({
      result: {
        items: [
          { kind: "turn_ended", turn_id: "t" },
          {
            kind: "response",
            turn_id: "t",
            updates: [{ sessionUpdate: "agent_message_chunk", content: { text: "hello" } }],
          },
        ],
      },
    });
  }) as typeof fetch;
  const client = createZoClient({
    workspaceId: "wsp_1",
    clientId: "id",
    clientSecret: "secret",
    fetch: fakeFetch,
    sleep: async () => undefined,
    now: () => 1_000_500,
  });
  const out = await client.ask("agent_1", "hi", "s1");
  assert.deepEqual(out, { reply: "hello", sessionId: "s1" });
  assert.equal(polls, 2);
  assert.ok(seen.every((call) => call.workspace === "wsp_1" && call.auth === "Bearer tok"));
});

test("a turn that did not complete is an error, not an empty reply", async () => {
  const fakeFetch = (async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).endsWith("/oauth/token")) return json({ access_token: "tok" });
    const { action } = JSON.parse(String(init?.body)) as { action: string };
    if (action === "zo.agent.send") return json({ result: { session_id: "s1" } });
    return json({
      result: {
        last_turn_ended_at: new Date(1_000_000).toISOString(),
        last_turn_outcome: "failed",
      },
    });
  }) as typeof fetch;
  const client = createZoClient({
    workspaceId: "w",
    clientId: "i",
    clientSecret: "s",
    fetch: fakeFetch,
    sleep: async () => undefined,
    now: () => 1_000_500,
  });
  await assert.rejects(client.ask("a", "hi"), /failed/u);
});

test("surfaces the denial code and caches the token between calls", async () => {
  let exchanges = 0;
  const fakeFetch = (async (url: string | URL | Request) => {
    if (String(url).endsWith("/oauth/token")) {
      exchanges += 1;
      return json({ access_token: "tok" });
    }
    return json({ error: { code: "permission_denied" } }, 403);
  }) as typeof fetch;
  const client = createZoClient({
    workspaceId: "w",
    clientId: "i",
    clientSecret: "s",
    fetch: fakeFetch,
    now: () => 5,
  });
  await assert.rejects(client.call("zo.agent.list", {}), /403 permission_denied/u);
  await assert.rejects(client.call("zo.agent.list", {}), /403 permission_denied/u);
  assert.equal(exchanges, 1);
});

test("credentials need all three values", () => {
  assert.equal(credentialsFromEnv({ ZO_WORKSPACE_ID: "w", ZO_SYSTEM_API_CLIENT_ID: "i" }), null);
  assert.deepEqual(
    credentialsFromEnv({
      ZO_WORKSPACE_ID: "w",
      ZO_SYSTEM_API_CLIENT_ID: "i",
      ZO_SYSTEM_API_CLIENT_SECRET: "s",
    }),
    { workspaceId: "w", clientId: "i", clientSecret: "s" },
  );
});

test("a token made stale by a grant change is replaced and the call retried once", async () => {
  let exchanges = 0;
  let calls = 0;
  const fakeFetch = (async (url: string | URL | Request) => {
    if (String(url).endsWith("/oauth/token")) {
      exchanges += 1;
      return json({ access_token: `tok${exchanges}` });
    }
    calls += 1;
    return calls === 1
      ? json({ error: { code: "authorization_changed" } }, 409)
      : json({ result: { ok: true } });
  }) as typeof fetch;
  const client = createZoClient({
    workspaceId: "w",
    clientId: "i",
    clientSecret: "s",
    fetch: fakeFetch,
    now: () => 5,
  });
  assert.deepEqual(await client.call("zo.agent.list", {}), { ok: true });
  assert.equal(exchanges, 2);
  assert.equal(calls, 2);
});

test("a follow-up does not return the previous turn's reply when that turn just ended", async () => {
  let gets = 0;
  let sent = false;
  const fakeFetch = (async (url: string | URL | Request, init?: RequestInit) => {
    if (String(url).endsWith("/oauth/token")) return json({ access_token: "tok" });
    const { action } = JSON.parse(String(init?.body)) as { action: string };
    if (action === "zo.agent.send") {
      sent = true;
      return json({ result: { session_id: "s1" } });
    }
    if (action === "zo.agent_session.get") {
      gets += 1;
      // Before the send and for the first poll after it, only the previous turn has ended.
      const ended = sent && gets > 2 ? 1_000_900 : 1_000_000;
      return json({
        result: {
          last_turn_ended_at: new Date(ended).toISOString(),
          last_turn_outcome: "completed",
        },
      });
    }
    const text = gets > 2 ? "second reply" : "first reply";
    return json({
      result: {
        items: [
          { kind: "turn_ended", turn_id: "t" },
          {
            kind: "response",
            turn_id: "t",
            updates: [{ sessionUpdate: "agent_message_chunk", content: { text } }],
          },
        ],
      },
    });
  }) as typeof fetch;
  const client = createZoClient({
    workspaceId: "w",
    clientId: "i",
    clientSecret: "s",
    fetch: fakeFetch,
    sleep: async () => undefined,
    now: () => 1_000_500,
  });
  const out = await client.ask("a", "close it", "s1");
  assert.equal(out.reply, "second reply");
});

test("createZoAgent asks through the client with its agent id", async () => {
  const calls: unknown[][] = [];
  const client = {
    call: async () => ({}),
    ask: async (...args: unknown[]) => (calls.push(args), { reply: "hi", sessionId: "s1" }),
  } as unknown as ZoClient;
  const agent = createZoAgent(client, "agent-1");
  assert.equal(agent.id, "agent-1");
  assert.deepEqual(await agent.ask("q", "s0"), { reply: "hi", sessionId: "s1" });
  assert.deepEqual(calls, [["agent-1", "q", "s0"]]);
});
