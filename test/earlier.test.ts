import assert from "node:assert/strict";
import { test } from "node:test";

import { createAnswerer } from "../src/answer.ts";
import { MAX_EARLIER_READS } from "../src/earlier.ts";
import { quoteRecent, type RecentContext } from "../src/recent.ts";

const speaker = { id: "42", platform: "discord", name: "sam" };
const said = (text: string): RecentContext["messages"] => [
  { id: text, speaker, author: "person", text },
];

async function run(replies: string[], recent: RecentContext) {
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
  const { reply, asked } = await run([tag, tag, `Here. ${tag}`, "too many"], endless);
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
});
