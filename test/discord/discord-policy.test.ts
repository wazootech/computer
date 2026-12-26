import assert from "node:assert/strict";
import { test } from "node:test";
import { admit, type IncomingMessage, type Policy } from "../../src/discord/discord-policy.ts";

const BOT = "900";
const policy: Policy = {
  guildIds: ["g1"],
  roleIds: ["staff"],
  channelIds: [],
  ownerIds: ["owner"],
  open: false,
};

function message(over: Partial<IncomingMessage> = {}): IncomingMessage {
  return {
    id: "m1",
    channel_id: "c1",
    guild_id: "g1",
    content: `<@${BOT}> how do I install it?`,
    author: { id: "u1" },
    member: { roles: ["staff"] },
    ...over,
  };
}

test("admits a role holder who mentions the bot and strips the mention", () => {
  assert.deepEqual(admit(message(), BOT, policy), { question: "how do I install it?" });
  assert.deepEqual(admit(message({ content: `<@!${BOT}>   hi   there` }), BOT, policy), {
    question: "hi there",
  });
});

test("only a mention reaches the bot: no mention, no answer", () => {
  assert.equal(admit(message({ content: "anyone around?" }), BOT, policy), null);
  assert.equal(admit(message({ content: `<@other> hi` }), BOT, policy), null);
});

test("denies people without the role, and admits a listed owner without one", () => {
  assert.equal(admit(message({ member: { roles: ["everyone"] } }), BOT, policy), null);
  assert.equal(admit(message({ member: undefined }), BOT, policy), null);
  assert.notEqual(
    admit(message({ member: { roles: [] }, author: { id: "owner" } }), BOT, policy),
    null,
  );
});

test("open mode admits any member of an allowlisted guild, and nothing else changes", () => {
  const open = { ...policy, open: true };
  assert.notEqual(admit(message({ member: { roles: [] } }), BOT, open), null);
  assert.equal(admit(message({ member: { roles: [] }, guild_id: "g2" }), BOT, open), null);
  assert.equal(admit(message({ member: { roles: [] }, content: "no mention" }), BOT, open), null);
});

test("denies other guilds, DMs, bots, webhooks and disallowed channels", () => {
  assert.equal(admit(message({ guild_id: "g2" }), BOT, policy), null);
  assert.equal(admit(message({ guild_id: undefined }), BOT, policy), null);
  assert.equal(admit(message({ author: { id: "u1", bot: true } }), BOT, policy), null);
  assert.equal(admit(message({ webhook_id: "w" }), BOT, policy), null);
  assert.equal(admit(message({ channel_id: "c2" }), BOT, { ...policy, channelIds: ["c1"] }), null);
});

test("an empty question after stripping the mention is ignored", () => {
  assert.equal(admit(message({ content: `<@${BOT}>` }), BOT, policy), null);
});

test("an empty allowlist admits nobody", () => {
  assert.equal(
    admit(message(), BOT, { guildIds: [], roleIds: [], channelIds: [], ownerIds: [], open: false }),
    null,
  );
});

test("a reply to the bot needs no mention; a reply to anyone else does", () => {
  const reply = (author: string, content = "and on Windows?") =>
    message({ type: 19, content, referenced_message: { ...message(), author: { id: author } } });
  assert.deepEqual(admit(reply(BOT), BOT, policy), { question: "and on Windows?" });
  assert.equal(admit(reply("u2"), BOT, policy), null);
  assert.equal(admit(reply(BOT, " "), BOT, policy), null);
  assert.equal(admit({ ...reply(BOT), referenced_message: null }, BOT, policy), null);
  assert.equal(admit({ ...reply(BOT), type: 0 }, BOT, policy), null);
  assert.equal(admit({ ...reply(BOT), member: { roles: [] } }, BOT, policy), null);
  assert.equal(admit(reply(""), "", policy), null);
});

test("a listed channel includes its threads", () => {
  const listed = { ...policy, channelIds: ["c1"] };
  const inThread = message({ channel_id: "t1" });
  assert.notEqual(admit(inThread, BOT, listed, "c1"), null);
  assert.equal(admit(inThread, BOT, listed, "c2"), null);
  assert.equal(admit(inThread, BOT, listed), null);
});
