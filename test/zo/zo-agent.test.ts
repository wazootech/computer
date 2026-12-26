import assert from "node:assert/strict";
import { test } from "node:test";

import {
  createZoAgent,
  createZoClient,
  credentialsFromEnv,
  replyFromHistory,
  type ZoClient,
} from "../../src/zo/zo-agent.ts";
import { fakeZo } from "./fake-zo.ts";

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
  const { client, calls } = fakeZo({ hi: { ms: 5_000 } });
  assert.deepEqual(await client.ask("agent_1", "hi", "s1"), { reply: "re: hi", sessionId: "s1" });
  assert.ok(calls.every((call) => call.workspace === "wsp_1" && call.auth === "Bearer tok"));
  // Read only once the turn ended, because a history is much larger than a status.
  assert.equal(calls.filter(({ action }) => action === "zo.agent_session.history").length, 1);
});

test("a turn that did not complete is an error, not an empty reply", async () => {
  const { client } = fakeZo({ hi: { ms: 1_000, outcome: "failed" } });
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
  const { client } = fakeZo({});
  assert.equal((await client.ask("a", "first", "s1")).reply, "re: first");
  assert.equal((await client.ask("a", "second", "s1")).reply, "re: second");
});

test("after a timeout, the next question gets its own reply and not the late one", async () => {
  const { client, calls } = fakeZo({ slow: { ms: 200_000 }, next: { ms: 10_000 } });
  await assert.rejects(client.ask("a", "slow", "s1"), /timed_out/u);
  assert.equal((await client.ask("a", "next", "s1")).reply, "re: next");
  const sent = calls.filter(({ action }) => action === "zo.agent.send");
  assert.deepEqual(
    sent.map(({ priority }) => priority),
    ["queue", "queue"],
  );
});

test("a turn whose tool calls fill several pages is still found, and one that failed is not", async () => {
  const { client } = fakeZo({ "look it up": { ms: 9_000, tools: 25 } }, 10);
  assert.equal((await client.ask("a", "look it up", "s1")).reply, "re: look it up");
  const late = fakeZo({ slow: { ms: 200_000, outcome: "failed" } });
  await assert.rejects(late.client.ask("a", "slow", "s1"), /timed_out/u);
  assert.equal((await late.client.ask("a", "next", "s1")).reply, "re: next");
});

test("a question gets its full time after a slow turn ahead of it, also if history lags", async () => {
  const { client } = fakeZo({ slow: { ms: 300_000 }, next: { ms: 150_000 } }, 100, 1);
  await assert.rejects(client.ask("a", "slow", "s1"), /timed_out/u);
  assert.equal((await client.ask("a", "next", "s1")).reply, "re: next");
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
