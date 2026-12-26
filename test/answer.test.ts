import assert from "node:assert/strict";
import { test } from "node:test";

import type { Agent } from "../src/agent.ts";
import { createAnswerer } from "../src/answer.ts";
import type { MemoryStore } from "../src/memory.ts";

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
const speaker = { id: "42", platform: "discord", name: "sam" };

function setup(replies: string[], existing = "", withMemory = true) {
  const asked: { text: string; session: string | undefined }[] = [];
  const saved: string[] = [];
  const sessions = new Map<string, string>();
  const agent: Agent = {
    id: "bot",
    async ask(text, session) {
      asked.push({ text, session });
      return { reply: replies.shift() ?? "", sessionId: session ?? `s${String(asked.length)}` };
    },
  };
  const memory: MemoryStore = {
    load: async () => existing,
    save: async (_id, notes) => void saved.push(notes),
  };
  const ask = createAnswerer({
    agent,
    sessions: { get: (k) => sessions.get(k), set: (k, v) => void sessions.set(k, v) },
    memory: withMemory ? memory : undefined,
    log: () => undefined,
  });
  return { ask, asked, saved, sessions };
}

test("shows the header and notes, and keeps one session per person per conversation", async () => {
  const { ask, asked, sessions } = setup(
    ["one <memory>Likes tea.</memory>", "two <memory>Likes tea.</memory>"],
    "Likes tea.",
  );
  await ask({ text: "hi", conversationId: "c1", speaker });
  await ask({ text: "again", conversationId: "c1", speaker });
  assert.match(asked[0]?.text ?? "", /\[from sam \| discord id 42\]/u);
  assert.match(asked[0]?.text ?? "", /Likes tea\./u);
  assert.equal(asked[1]?.session, "s1");
  assert.equal(sessions.get("agent:bot:discord:c1:42"), "s1");
});

test("saves a returned notes block, hides it, and announces the first save once", async () => {
  const { ask, saved } = setup(["Sure. <memory>Goes by Sam.</memory>"]);
  let announced = 0;
  const reply = await ask({
    text: "I'm Sam",
    conversationId: "c1",
    speaker,
    announce: async () => void announced++,
  });
  assert.equal(reply, "Sure.");
  await settle();
  assert.deepEqual(saved, ["Goes by Sam."]);
  assert.equal(announced, 1);
});

test("asks once more for notes when the reply skipped its block", async () => {
  const { ask, asked, saved } = setup(["Hello.", "<memory>Asked about tea.</memory>"]);
  assert.equal(await ask({ text: "tea?", conversationId: "c1", speaker }), "Hello.");
  await settle();
  assert.equal(asked.length, 2);
  assert.equal(asked[1]?.session, undefined);
  assert.deepEqual(saved, ["Asked about tea."]);
});

test("notes that could not be read are never overwritten, but can still be forgotten", async () => {
  const saved: string[] = [];
  const asked: string[] = [];
  const replies = ["Hi. <memory>New person.</memory>", "Hello.", "Done. <memory></memory>"];
  const ask = createAnswerer({
    agent: {
      id: "bot",
      ask: async (text) => {
        asked.push(text);
        return { reply: replies.shift() ?? "", sessionId: "s" };
      },
    },
    sessions: { get: () => undefined, set: () => undefined },
    memory: {
      load: async () => {
        throw new Error("disk is busy");
      },
      save: async (_id, notes) => void saved.push(notes),
    },
    log: () => undefined,
  });
  for (const text of ["hi", "hello", "forget me"])
    await ask({ text, conversationId: "c1", speaker });
  await settle();
  assert.match(asked[0] ?? "", /\[notes: could not be read this time\]/u);
  assert.equal(asked.length, 3); // no extra call to extract notes
  assert.deepEqual(saved, [""]);
});

test("a bot without memory never loads, saves or extracts notes", async () => {
  const { ask, asked, saved } = setup(["Hi. <memory>x</memory>"], "secret", false);
  assert.equal(await ask({ text: "hi", conversationId: "c1", speaker }), "Hi.");
  await settle();
  assert.equal(asked.length, 1);
  assert.match(asked[0]?.text ?? "", /\[notes: none yet\]/u);
  assert.deepEqual(saved, []);
});
