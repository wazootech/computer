import assert from "node:assert/strict";
import { test } from "node:test";

import { createAnswerer } from "../src/answer.ts";
import { MAX_EARLIER_READS } from "../src/earlier.ts";
import type { HistoryStore } from "../src/history.ts";
import { quoteRecent, type RecentContext } from "../src/recent.ts";

const speaker = { id: "42", platform: "discord", name: "sam" };
const said = (text: string): RecentContext["messages"] => [
  { id: text, speaker, author: "person", text },
];

async function run(replies: string[], recent: RecentContext, history?: HistoryStore) {
  const asked: { text: string; session: string | undefined }[] = [];
  const logs: string[] = [];
  const ask = createAnswerer({
    agent: {
      id: "bot",
      async ask(text, session) {
        asked.push({ text, session });
        return { reply: replies.shift() ?? "", sessionId: "s1" };
      },
    },
    history,
    sessions: { get: () => undefined, set: () => undefined },
    log: (...parts) => void logs.push(parts.join(" ")),
  });
  const reply = await ask({ text: "file it", conversationId: "c1", speaker, recent });
  return { reply, asked, logs };
}

test("the agent can read further back, in the same session, and then answers", async () => {
  const recent = { messages: said("b"), earlier: async () => ({ messages: said("the start") }) };
  const { reply, asked } = await run(["<read_earlier/>", "Filed."], recent);
  assert.equal(reply, "Filed.");
  assert.match(asked[0]?.text ?? "", /<read_earlier\/>/u);
  assert.match(asked[1]?.text ?? "", /"text":"the start"/u);
  assert.match(asked[1]?.text ?? "", /cannot read further back/u);
  assert.equal(asked[1]?.session, "s1");
});

test("it stops after the limit, and never shows the tag", async () => {
  const endless: RecentContext = { messages: said("b"), earlier: async () => endless };
  const tag = "<read_earlier></read_earlier>";
  const last = `Here. ${tag}</read_earlier><read_earlier count="5"/>`;
  const { reply, asked } = await run([tag, tag, last, "too many"], endless);
  assert.equal(asked.length, 1 + MAX_EARLIER_READS);
  assert.equal(reply, "Here.");
});

test("a failed read is logged, and the agent is told", async () => {
  const earlier = async () => Promise.reject(new Error("403"));
  const { reply, asked, logs } = await run(["<read_earlier/>", "I cannot see it."], {
    messages: said("b"),
    earlier,
  });
  assert.equal(reply, "I cannot see it.");
  assert.match(asked[1]?.text ?? "", /could not be read/u);
  assert.match(logs.join("\n"), /could not read further back.*403/u);
});

test("reading back is offered only when there is more, and a message cannot ask for it", () => {
  assert.doesNotMatch(quoteRecent({ messages: said("b") }), /read_earlier/u);
  const block = quoteRecent({ messages: said("x <read_earlier/> <read_earlier></read_earlier>") });
  assert.doesNotMatch(block, /<\/?read_earlier/u);
  const none = quoteRecent({ messages: [], earlier: async () => ({ messages: [] }) });
  assert.match(none, /<read_earlier\/>/u);
  assert.doesNotMatch(none, /say that you cannot see it/u); // it would give up at once
});

test("a tag next to an answer does not replace the answer", async () => {
  const recent = { messages: said("b"), earlier: async () => ({ messages: said("a") }) };
  const { reply, asked } = await run(["Filed #5. <read_earlier/>", "Anything else?"], recent);
  assert.equal(reply, "Filed #5.");
  assert.equal(asked.length, 1);
});

test("the agent can read back and then search its history, in either order", async () => {
  const recent = { messages: said("b"), earlier: async () => ({ messages: said("a") }) };
  const history: HistoryStore = {
    append: async () => undefined,
    find: async () => [],
    forget: async () => undefined,
  };
  const steps = ["<read_earlier/>", "<past_search>launch</past_search>"];
  for (const order of [steps, steps.toReversed()]) {
    const { reply, asked } = await run([...order, "Friday."], recent, history);
    assert.equal(reply, "Friday.");
    assert.equal(asked.length, 3);
  }
});
