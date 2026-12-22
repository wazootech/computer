
import assert from "node:assert/strict";
import { test } from "node:test";

import type { Question } from "../../src/answer.ts";
import { NOTES_NOTICE } from "../../src/memory.ts";
import { createRateLimiter } from "../../src/rate-limit.ts";
import { createMessageHandler } from "../../src/slack/handler.ts";
import type { IncomingSlackEvent } from "../../src/slack/policy.ts";
import { WebClient } from '@slack/web-api';

const BOT_USER_ID = "U0BOTID";
const CHANNEL_ID = "C0CHANNELID";
const USER_ID = "U0USERID";
const TEAM_ID = "T0TEAMID";
const policy = { teamIds: [TEAM_ID], channelIds: [], ownerIds: [], open: true };

const slackEvent = (eventId: string, content = `<@${BOT_USER_ID}> hello`, user = USER_ID): IncomingSlackEvent => ({
  token: "faketoken",
  team_id: TEAM_ID,
  api_app_id: "A0APPID",
  event: {
    client_msg_id: `client_msg_id_${eventId}`,
    type: "message",
    text: content,
    user: user,
    ts: `${Date.now() / 1000}`,
    team: TEAM_ID,
    channel: CHANNEL_ID,
    event_ts: `${Date.now() / 1000}`,
    channel_type: "channel",
  },
  type: "event_callback",
  event_id: eventId,
  event_time: Math.floor(Date.now() / 1000),
  authorizations: [
    {
      enterprise_id: null,
      team_id: TEAM_ID,
      user_id: BOT_USER_ID,
      is_bot: true,
      scope: "bot",
    },
  ],
  is_ext_shared_channel: false,
  event_context: "event_context",
});

function setup(answer: (q: Question) => Promise<string>, gapMs = 0) {
  const replies: { channel: string; text: string; thread_ts?: string }[] = [];
  const asked: Question[] = [];
  const mockWebClient = {
    chat: {
      postMessage: async (options: { channel: string; text: string; thread_ts?: string }) => {
        replies.push(options);
        return { ok: true, ts: `${Date.now() / 1000}` };
      },
    },
  } as unknown as WebClient;

  const handle = createMessageHandler({
    policy,
    limiter: createRateLimiter({ gapMs, perPersonPerHour: 100, totalPerHour: 100 }),
    slackWebClient: mockWebClient,
    ask: async (q) => (asked.push(q), answer(q)),
    log: () => undefined,
    botUserId: () => BOT_USER_ID,
  });
  return { handle, replies, asked };
}

test("answers an admitted mention as a Slack speaker, once per event id", async () => {
  const { handle, replies, asked } = setup(async () => "hi there");
  await handle(slackEvent("Ev1"));
  await handle(slackEvent("Ev1")); // Duplicate event should be ignored
  assert.deepEqual(replies.map(r => r.text), ["hi there"]);
  assert.equal(asked[0]?.text, "hello");
  assert.equal(asked[0]?.conversationId, CHANNEL_ID);
  assert.deepEqual(asked[0]?.speaker, { id: USER_ID, platform: "slack", name: USER_ID });
});

test("ignores a message that does not mention the bot", async () => {
  const { handle, replies } = setup(async () => "x");
  await handle(slackEvent("Ev2", "just chatting"));
  assert.deepEqual(replies, []);
});

test("says so once when rate limited", async () => {
  const { handle, replies } = setup(async () => "ok", 60_000);
  await handle(slackEvent("Ev3", `<@${BOT_USER_ID}> first`));
  await handle(slackEvent("Ev4", `<@${BOT_USER_ID}> second`)); // This should be rate-limited
  await handle(slackEvent("Ev5", `<@${BOT_USER_ID}> third`)); // This should also be rate-limited
  assert.equal(replies.length, 2);
  assert.match(replies[1]?.text ?? "", /moment/u);
});

test("posts the notes notice after the answer", async () => {
  const { handle, replies } = setup(async (q) => {
    await q.announce?.();
    return "answer";
  });
  await handle(slackEvent("Ev6"));
  // Need a small delay to allow the announce promise to resolve and post
  await new Promise((resolve) => setTimeout(resolve, 10)); 
  assert.deepEqual(replies.map(r => r.text), ["answer", NOTES_NOTICE]);
});

test("a failed answer posts nothing and does not throw", async () => {
  const { handle, replies } = setup(async () => {
    throw new Error("agent down");
  });
  await handle(slackEvent("Ev7"));
  assert.deepEqual(replies, []);
});
