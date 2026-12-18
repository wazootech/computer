import assert from "node:assert/strict";
import { test } from "node:test";
import { createHttpAgent } from "../../src/http/index.ts";

interface RequestBody {
  model: string;
  messages: { role: string; content: string }[];
}

function fakeFetch(replies: string[]) {
  const bodies: RequestBody[] = [];
  const send = async (input: string | URL | Request, init?: RequestInit): Promise<Response> => {
    assert.equal(String(input), "https://llm.test/v1/chat/completions");
    const headers = new Headers(init?.headers);
    assert.equal(headers.get("authorization"), "Bearer test-key");
    bodies.push(JSON.parse(String(init?.body)) as RequestBody);
    const content = replies[bodies.length - 1] ?? "";
    return new Response(JSON.stringify({ choices: [{ message: { content } }] }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };
  return { send: send as typeof fetch, bodies };
}

test("keeps the session and sends the system prompt once", async () => {
  const { send, bodies } = fakeFetch(["first reply", "second reply"]);
  const agent = createHttpAgent({
    id: "llm",
    apiBase: "https://llm.test/",
    apiKey: "test-key",
    model: "test-model",
    system: "You are helpful.",
    fetch: send,
  });
  const first = await agent.ask("hello");
  const second = await agent.ask("again", first.sessionId);
  assert.equal(first.reply, "first reply");
  assert.equal(second.reply, "second reply");
  assert.equal(second.sessionId, first.sessionId);
  assert.equal(bodies.length, 2);
  assert.equal(bodies[0]?.messages[0]?.content, "You are helpful.");
  assert.equal(bodies[1]?.messages.length, 4);
  assert.deepEqual(
    bodies[1]?.messages.map((message) => message.role),
    ["system", "user", "assistant", "user"],
  );
});

test("surfaces a failed call instead of an empty reply", async () => {
  const agent = createHttpAgent({
    id: "llm",
    apiBase: "https://llm.test",
    apiKey: "test-key",
    model: "test-model",
    fetch: (async () => new Response("rate limited", { status: 429 })) as typeof fetch,
  });
  await assert.rejects(agent.ask("hello"), /429/u);
});
