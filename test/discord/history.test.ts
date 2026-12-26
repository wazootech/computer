import assert from "node:assert/strict";
import { test } from "node:test";

import { NOTES_NOTICE } from "../../src/memory.ts";
import type { IncomingMessage } from "../../src/discord/discord-policy.ts";
import { createHistoryReader } from "../../src/discord/history.ts";

const BOT = "900";
const post = (id: string, content: string, extra: Partial<IncomingMessage> = {}) => ({
  id,
  channel_id: "c1",
  content,
  type: 0,
  author: { id: "1", username: "ana", global_name: "Ana" },
  ...extra,
});
const bot = { id: BOT, username: "computer", bot: true };
const replyTo = (id: string, channel = "c1") => ({
  type: 19,
  message_reference: { message_id: id, channel_id: channel },
});

/** Serves canned bodies by path; anything else fails like a missing permission. */
function setup(bodies: Record<string, unknown>, limit = 10, notesNotice?: string) {
  const paths: string[] = [];
  const logs: string[] = [];
  const read = createHistoryReader({
    get: async (path) => {
      paths.push(path);
      if (path in bodies) return bodies[path];
      throw new Error("403 Missing Access");
    },
    limit,
    botUserId: () => BOT,
    log: (...parts) => void logs.push(parts.join(" ")),
    notesNotice,
  });
  return { read, paths, logs };
}
const WINDOW = "/channels/c1/messages?before=m9&limit=10";

test("reads only the mention's channel, before the mention, and returns the oldest first", async () => {
  const { read, paths } = setup({ [WINDOW]: [post("m2", "newer"), post("m1", "older")] });
  const recent = await read(post("m9", "?"));
  assert.deepEqual(paths, [WINDOW]);
  assert.deepEqual(
    recent?.messages.map(({ text }) => text),
    ["older", "newer"],
  );
  assert.equal(recent?.incomplete, false);
  assert.deepEqual(recent?.messages[0]?.speaker, { id: "1", platform: "discord", name: "Ana" });
});

test("tells people, apps and the bot apart, and drops notices", async () => {
  const { read } = setup({
    [WINDOW]: [
      post("m7", "", { type: 7 }), // someone joined
      post("m6", NOTES_NOTICE, { author: bot }),
      post("m5", "hook", { webhook_id: "w" }),
      post("m4", ""),
      post("m3", "part two", { author: bot }),
      post("m2", "part one", { author: bot, ...replyTo("m1") }),
      post("m1", `<@${BOT}> hi`),
    ],
  });
  const recent = await read(post("m9", "?"));
  assert.deepEqual(
    recent?.messages.map(({ author, text, replyToId }) => [author, text, replyToId]),
    [
      ["person", "@you hi", undefined],
      ["self", "part one", "m1"],
      ["self", "part two", "m1"],
      ["person", "(no readable text, such as an attachment or embed)", undefined],
      ["app", "hook", undefined],
    ],
  );
});

test("includes the message replied to, sent along, fetched, or already in the window", async () => {
  const old = post("m0", "long ago");
  const marked = (r: Awaited<ReturnType<ReturnType<typeof setup>["read"]>>) =>
    r?.messages.map(({ id, isReplyTarget }) => `${id}${isReplyTarget ? "*" : ""}`);
  const sent = setup({ [WINDOW]: [post("m1", "x")] });
  const question = post("m9", "?", replyTo("m0"));
  assert.deepEqual(marked(await sent.read({ ...question, referenced_message: old })), [
    "m0*",
    "m1",
  ]);
  const fetched = setup({ [WINDOW]: [post("m1", "x")], "/channels/c1/messages/m0": old });
  assert.deepEqual(marked(await fetched.read(question)), ["m0*", "m1"]);
  const inWindow = setup({ [WINDOW]: [post("m1", "x"), old] });
  assert.deepEqual(marked(await inWindow.read({ ...question, referenced_message: old })), [
    "m0*",
    "m1",
  ]);
  assert.deepEqual(marked(await inWindow.read({ ...question, referenced_message: null })), [
    "m0",
    "m1",
  ]);
});

test("never reads a message from another channel", async () => {
  const { read, paths } = setup({ [WINDOW]: [] });
  await read(post("m9", "?", replyTo("m0", "secret")));
  assert.deepEqual(paths, [WINDOW]);
});

test("shows the message a thread was started from", async () => {
  const starter = post("m1", "", { type: 21, referenced_message: post("p1", "the topic") });
  const { read } = setup({ [WINDOW]: [starter] });
  assert.equal((await read(post("m9", "?")))?.messages[0]?.text, "the topic");
});

test("a failed read is logged and reported, and keeps what could be read", async () => {
  const { read, logs } = setup({});
  const referenced_message = post("m0", "kept");
  const recent = await read(post("m9", "?", { ...replyTo("m0"), referenced_message }));
  assert.equal(recent?.incomplete, true);
  assert.equal(recent?.messages[0]?.text, "kept");
  assert.match(logs.join("\n"), /could not read recent messages in c1.*403 Missing Access/u);
});

test("an empty list, which is how a missing permission looks, logs a hint", async () => {
  const { read, logs } = setup({ [WINDOW]: [] });
  assert.deepEqual((await read(post("m9", "?")))?.messages, []);
  assert.match(logs[0] ?? "", /Read Message History/u);
});

test("zero reads nothing, and an impossible limit is refused", async () => {
  const { read, paths } = setup({}, 0);
  assert.equal(await read(post("m9", "?", replyTo("m0"))), undefined);
  assert.deepEqual(paths, []);
  for (const limit of [-1, 1.5, 101, Number.NaN])
    assert.throws(() => setup({}, limit), /whole number from 0 to 100/u);
});

test("leaves out the bot's own notes notice, in whichever words it uses", async () => {
  for (const notice of [undefined, "jotted that down"]) {
    const said = post("m1", notice ?? NOTES_NOTICE, { author: bot });
    const { read } = setup({ [WINDOW]: [post("m2", "thanks"), said] }, 10, notice);
    const recent = await read(post("m9", "?"));
    assert.deepEqual(
      recent?.messages.map(({ id }) => id),
      ["m2"],
    );
  }
});

test("a reply to a thread's first entry marks the message it shows", async () => {
  const starter = post("s1", "", { type: 21, referenced_message: post("p1", "the topic") });
  const entry = "/channels/c1/messages/s1";
  // Discord leaves the message the entry points at out of a reply to it.
  const referenced_message = post("s1", "", { type: 21 });
  const question = post("m9", "?", { ...replyTo("s1"), referenced_message });
  // In a long thread, the first entry is no longer among the recent messages.
  for (const window of [[starter], []]) {
    const recent = await setup({ [WINDOW]: window, [entry]: starter }).read(question);
    const shown = recent?.messages.map(({ text, isReplyTarget }) => [text, isReplyTarget]);
    assert.deepEqual(shown, [["the topic", true]]);
  }
  const lost = await setup({ [WINDOW]: [], [entry]: referenced_message }).read(question);
  assert.equal(lost?.incomplete, true);
});

test("reads further back in the same channel, until it reaches the start", async () => {
  const older = (before: string) => `/channels/c1/messages?before=${before}&limit=50`;
  const page = Array.from({ length: 50 }, (_, n) => post(`o${String(n)}`, "old"));
  const { read, paths } = setup(
    {
      "/channels/c1/messages?before=m9&limit=2": [post("m8", "b"), post("m7", "a")],
      [older("m7")]: page,
      [older("o49")]: [post("f1", "first")],
    },
    2,
  );
  const recent = await read(post("m9", "?"));
  assert.equal(paths.length, 1); // nothing more is read until the agent asks
  const back = await recent?.earlier?.();
  assert.equal(back?.messages.length, 50);
  const start = await back?.earlier?.();
  assert.equal(start?.messages[0]?.text, "first");
  assert.equal(start?.earlier, undefined);
});
