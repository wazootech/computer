import assert from "node:assert/strict";
import { test } from "node:test";

import type { Agent } from "../src/agent.ts";
import { createAnswerer, type SessionScope } from "../src/answer.ts";
import type { RecentMessage } from "../src/recent.ts";

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));
const ana = { id: "1", platform: "discord", name: "Ana" };
const bo = { id: "2", platform: "discord", name: "Bo" };
const bot = { id: "900", platform: "discord", name: "computer" };
const said = (id: string, speaker: typeof ana, text: string): RecentMessage => ({
  id,
  speaker,
  author: "person",
  text,
});
const botSaid = (id: string, replyToId: string, text: string): RecentMessage => ({
  ...said(id, bot, text),
  author: "self",
  replyToId,
});

function setup(sessionScope?: SessionScope, reply: Agent["ask"] = async () => plain("ok")) {
  const asked: { text: string; session: string | undefined }[] = [];
  const saved: [string, string][] = [];
  const loaded: string[] = [];
  const sessions = new Map<string, string>();
  let running = 0;
  let mostAtOnce = 0;
  const agent: Agent = {
    id: "bot",
    async ask(text, session) {
      asked.push({ text, session });
      mostAtOnce = Math.max(mostAtOnce, ++running);
      await new Promise((resolve) => setTimeout(resolve, 1));
      running--;
      const answered = await reply(text, session);
      const sessionId = answered.sessionId || (session ?? `s${String(asked.length)}`);
      return { ...answered, sessionId };
    },
  };
  const ask = createAnswerer({
    agent,
    sessions: { get: (k) => sessions.get(k), set: (k, v) => void sessions.set(k, v) },
    memory: {
      load: async (id) => (loaded.push(id), id === "1" ? "Ana is job hunting." : ""),
      save: async (id, notes) => void saved.push([id, notes]),
    },
    ...(sessionScope === undefined ? {} : { sessionScope }),
    log: () => undefined,
  });
  return { ask, asked, saved, loaded, sessions, most: () => mostAtOnce };
}
const plain = (reply: string, sessionId = "") => ({ reply, sessionId });

test("by default each person has a session, and only their own notes reach it", async () => {
  const { ask, asked, sessions } = setup();
  await ask({ text: "hi", conversationId: "c", speaker: ana, messageId: "m1" });
  const recent = { messages: [said("m1", ana, "hi")] };
  await ask({ text: "and me?", conversationId: "c", speaker: bo, messageId: "m2", recent });
  const boTurn = asked.find(({ text }) => text.includes("[from Bo"));
  assert.match(asked[0]?.text ?? "", /job hunting/u);
  assert.doesNotMatch(boTurn?.text ?? "", /job hunting/u);
  assert.match(boTurn?.text ?? "", /"from":"Ana"/u);
  assert.deepEqual([...sessions.keys()], ["agent:bot:discord:c:1", "agent:bot:discord:c:2"]);
});

test("a shared session is one per conversation and never reads, shows or saves notes", async () => {
  const { ask, asked, saved, loaded, sessions } = setup("conversation", async () =>
    plain("Noted. <memory>Ana is job hunting.</memory>"),
  );
  let announced = 0;
  const announce = async () => void announced++;
  const reply = await ask({ text: "hi", conversationId: "c", speaker: ana, announce });
  await ask({ text: "what do you know?", conversationId: "c", speaker: bo, announce });
  await ask({ text: "elsewhere", conversationId: "d", speaker: bo, announce });
  await settle();
  assert.equal(reply, "Noted.");
  assert.deepEqual(
    asked.map(({ session }) => session),
    [undefined, "s1", undefined],
  );
  assert.ok(asked.every(({ text }) => !text.includes("job hunting")));
  assert.match(asked[1]?.text ?? "", /^\[from Bo \| discord id 2\]\n\[shared session: /u);
  assert.deepEqual([loaded, saved, announced], [[], [], 0]);
  assert.deepEqual(
    [...sessions.keys()],
    ["shared:agent:bot:discord:c", "shared:agent:bot:discord:d"],
  );
});

test("a shared session answers one question at a time, in order", async () => {
  const { ask, asked, most } = setup("conversation");
  await Promise.all(
    [ana, bo, ana].map((speaker, i) =>
      ask({ text: `q${String(i)}`, conversationId: "c", speaker }),
    ),
  );
  assert.equal(most(), 1);
  assert.deepEqual(
    asked.map(({ text }) => text.slice(-2)),
    ["q0", "q1", "q2"],
  );
});

test("a follow-up is shown only what its session has not seen", async () => {
  const { ask, asked } = setup("conversation");
  const messages = [said("m0", bo, "chatter")];
  await ask({
    text: "first",
    conversationId: "c",
    speaker: ana,
    messageId: "m1",
    recent: { messages },
  });
  const later = [
    ...messages,
    said("m1", ana, "first"),
    botSaid("m2", "m1", "the answer"),
    said("m3", bo, "new chatter"),
  ];
  await ask({
    text: "second",
    conversationId: "c",
    speaker: bo,
    messageId: "m4",
    recent: { messages: later },
  });
  const second = asked[1]?.text ?? "";
  assert.match(second, /new chatter/u);
  assert.doesNotMatch(second, /"chatter"|"first"|the answer/u);
});

test("the bot's answers to someone else stay visible, and so does the message replied to", async () => {
  const { ask, asked } = setup();
  const question = said("m1", ana, "launch day?");
  const turn = { conversationId: "c", speaker: bo, text: "hm" };
  await ask({ ...turn, messageId: "m2", recent: { messages: [question] } });
  const recent = {
    messages: [{ ...question, isReplyTarget: true }, botSaid("m3", "m1", "Friday.")],
  };
  await ask({ ...turn, messageId: "m4", recent });
  const second = asked.filter(({ text }) => text.endsWith("\nhm")).at(-1)?.text ?? "";
  assert.match(second, /"replied_to":true,"text":"launch day\?"/u);
  assert.match(second, /Friday\./u);
});

test("messages are shown again when a turn failed or the agent started a new session", async () => {
  let turn = 0;
  const { ask, asked } = setup("conversation", async () => {
    turn++;
    if (turn === 1) throw new Error("agent down");
    return plain("ok", `new-${String(turn)}`);
  });
  const q = {
    text: "q",
    conversationId: "c",
    speaker: bo,
    recent: { messages: [said("m0", ana, "context")] },
  };
  await assert.rejects(ask({ ...q, messageId: "m1" }));
  await ask({ ...q, messageId: "m2" });
  await ask({ ...q, messageId: "m3" }); // continues new-2, but is answered in new-3
  await ask({ ...q, messageId: "m4" }); // new-3 saw nothing
  assert.deepEqual(
    asked.map(({ text }) => text.includes('"context"')),
    [true, true, false, true],
  );
});
