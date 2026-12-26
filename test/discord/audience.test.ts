import assert from "node:assert/strict";
import { test } from "node:test";

import type { Question } from "../../src/answer.ts";
import { createAudienceReader, messageLink } from "../../src/discord/audience.ts";
import { createMessageHandler } from "../../src/discord/handler.ts";
import { createRateLimiter } from "../../src/rate-limit.ts";

const VIEW = "1024";
const message = { id: "9", guild_id: "1", channel_id: "5" };
const everyone = (allow: string, deny: string) => [{ id: "1", allow, deny }];

function reader(bodies: Record<string, unknown>, now = () => 0) {
  const paths: string[] = [];
  const logs: string[] = [];
  const read = createAudienceReader({
    get: async (path) => {
      paths.push(path);
      if (!(path in bodies)) throw new Error("403");
      return bodies[path];
    },
    log: (...parts) => void logs.push(parts.join(" ")),
    now,
  });
  return { read, paths, logs };
}
const roles = (permissions: string) => ({ "/guilds/1/roles": [{ id: "1", permissions }] });

test("a channel is public only when everyone may view it", async () => {
  const cases = [
    { base: VIEW, rules: [], expected: "public" },
    { base: "0", rules: [], expected: "private" },
    { base: VIEW, rules: everyone("0", VIEW), expected: "private" },
    { base: "0", rules: everyone(VIEW, "0"), expected: "public" },
    { base: "0", rules: [{ id: "77", allow: VIEW, deny: "0" }], expected: "private" },
    { base: VIEW, rules: undefined, expected: "private" },
  ];
  for (const { base, rules, expected } of cases) {
    const channel = { type: 0, permission_overwrites: rules };
    const { read } = reader({ "/channels/5": channel, ...roles(base) });
    assert.equal(await read(message), expected);
  }
});

test("a public thread follows its parent, and a private thread is private", async () => {
  const hidden = { type: 0, permission_overwrites: everyone("0", VIEW) };
  const open = { type: 0, permission_overwrites: [] };
  for (const [type, parent, expected] of [
    [11, open, "public"],
    [11, hidden, "private"],
    [12, open, "private"],
  ] as const) {
    const thread = { type, parent_id: "6", permission_overwrites: [] };
    const { read } = reader({ "/channels/5": thread, "/channels/6": parent, ...roles(VIEW) });
    assert.equal(await read(message), expected);
  }
});

test("a failed read is private, is logged, and is tried again", async () => {
  const { read, paths, logs } = reader({});
  assert.equal(await read(message), "private");
  assert.equal(await read(message), "private");
  assert.equal(paths.length, 2);
  assert.match(logs[0] ?? "", /treating it as private: 403/u);
});

test("the answer is reused for a minute", async () => {
  let time = 0;
  const channel = { type: 0, permission_overwrites: [] };
  const { read, paths } = reader({ "/channels/5": channel, ...roles(VIEW) }, () => time);
  await read(message);
  await read(message);
  assert.equal(paths.length, 2);
  time = 60_001;
  await read(message);
  assert.equal(paths.length, 4);
});

test("messageLink opens the message, and a direct message is private", async () => {
  assert.equal(messageLink(message), "https://discord.com/channels/1/5/9");
  assert.equal(await reader({}).read({ id: "9", channel_id: "5" }), "private");
});

test("the handler links the message and asks who reads it only when the answerer does", async () => {
  const questions: Question[] = [];
  let reads = 0;
  const handle = createMessageHandler({
    policy: { guildIds: ["1"], roleIds: [], channelIds: [], ownerIds: ["7"], open: false },
    limiter: createRateLimiter({ gapMs: 0, perPersonPerHour: 9, totalPerHour: 9 }),
    rest: { reply: async () => 1, keepTyping: () => () => undefined },
    ask: async (question) => {
      questions.push(question);
      return "ok";
    },
    readAudience: async () => {
      reads++;
      return "public";
    },
    log: () => undefined,
    botUserId: () => "900",
  });
  await handle({ ...message, content: "<@900> hi", author: { id: "7" } });
  assert.equal(questions[0]?.link, "https://discord.com/channels/1/5/9");
  assert.equal(reads, 0);
  assert.equal(await questions[0]?.readAudience?.(), "public");
});
