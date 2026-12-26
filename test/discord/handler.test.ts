import assert from "node:assert/strict";
import { test } from "node:test";

import type { Question } from "../../src/answer.ts";
import { NOTES_NOTICE } from "../../src/memory.ts";
import { createRateLimiter } from "../../src/rate-limit.ts";
import { createMessageHandler } from "../../src/discord/handler.ts";
import { DEFAULT_WORDING } from "../../src/discord/wording.ts";

const BOT = "900";
const policy = { guildIds: ["g1"], roleIds: [], channelIds: [], ownerIds: [], open: true };
const message = (id: string, content = `<@${BOT}> hello`) => ({
  id,
  channel_id: "c1",
  guild_id: "g1",
  content,
  author: { id: "42", username: "sam", global_name: "Sam R" },
});

function setup(
  answer: (q: Question) => Promise<string>,
  gapMs = 0,
  over: Partial<Parameters<typeof createMessageHandler>[0]> = {},
) {
  const replies: string[] = [];
  const typing: string[] = [];
  const asked: Question[] = [];
  const handle = createMessageHandler({
    policy,
    limiter: createRateLimiter({ gapMs, perPersonPerHour: 100, totalPerHour: 100 }),
    rest: {
      reply: async (_target, text) => (replies.push(text), 1),
      keepTyping: (channel) => (typing.push(channel), () => undefined),
    },
    ask: async (q) => (asked.push(q), answer(q)),
    log: () => undefined,
    botUserId: () => BOT,
    ...over,
  });
  return { handle, replies, typing, asked };
}

test("answers an admitted mention as a Discord speaker, once per message id", async () => {
  const { handle, replies, typing, asked } = setup(async () => "hi there");
  await handle(message("m1"));
  await handle(message("m1"));
  assert.deepEqual(replies, ["hi there"]);
  assert.deepEqual(typing, ["c1"]);
  assert.equal(asked[0]?.text, "hello");
  assert.equal(asked[0]?.conversationId, "c1");
  assert.deepEqual(asked[0]?.speaker, { id: "42", platform: "discord", name: "Sam R" });
});

test("ignores a message that does not mention the bot", async () => {
  const { handle, replies } = setup(async () => "x");
  await handle(message("m1", "just chatting"));
  assert.deepEqual(replies, []);
});

test("says so once when rate limited", async () => {
  const { handle, replies } = setup(async () => "ok", 60_000);
  await handle(message("m1"));
  await handle(message("m2"));
  await handle(message("m3"));
  assert.equal(replies.length, 2);
  assert.match(replies[1] ?? "", /moment/u);
});

test("posts the notes notice after the answer", async () => {
  const { handle, replies } = setup(async (q) => {
    void q.announce?.();
    return "answer";
  });
  await handle(message("m1"));
  await new Promise((resolve) => setTimeout(resolve, 10));
  assert.deepEqual(replies, ["answer", NOTES_NOTICE]);
});

test("says so when an answer failed, once and after no other line", async () => {
  const { handle, replies, asked } = setup(async () => {
    throw new Error("agent down");
  });
  await handle(message("m1"));
  assert.deepEqual(replies, [DEFAULT_WORDING.failedAnswer]);
  assert.equal(asked.length, 1); // never retried: the agent may already have acted
});

test("a failed answer does not throw when Discord is down too", async () => {
  const reply = async () => Promise.reject(new Error("discord down"));
  const rest = { reply, keepTyping: () => () => undefined };
  const { handle } = setup(async () => Promise.reject(new Error("agent down")), 0, { rest });
  await handle(message("m1"));
});

test("a bot can use its own words for what it says without the agent", async () => {
  const wording = {
    emptyAnswer: "zoned out",
    tooSoon: "easy, man",
    notesNotice: "jotted that down",
  };
  const { handle, replies } = setup(async (q) => (void q.announce?.(), ""), 60_000, { wording });
  await handle(message("m1"));
  await new Promise((resolve) => setTimeout(resolve, 10));
  await handle(message("m2"));
  assert.deepEqual(replies, ["zoned out", "jotted that down", "easy, man"]);
});

test("asks which channel a thread is in only for a question outside the listed channels", async () => {
  const asked: string[] = [];
  const { handle, replies } = setup(async () => "ok", 0, {
    policy: { ...policy, channelIds: ["parent", "c1"] },
    readParent: async ({ id, channel_id }) => (asked.push(id), channel_id.replace("in-", "")),
  });
  await handle(message("listed"));
  await handle({ ...message("chat", "just chatting"), channel_id: "in-parent" });
  await handle({ ...message("yes"), channel_id: "in-parent" });
  await handle({ ...message("no"), channel_id: "in-other" });
  assert.deepEqual(asked, ["yes", "no"]);
  assert.equal(replies.length, 2);
});
