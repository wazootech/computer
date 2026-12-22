
import assert from "node:assert/strict";
import { test } from "node:test";
import { admit, type IncomingSlackEvent, type Policy } from "../../src/slack/policy.ts";

const BOT_USER_ID = "U0BOTID";
const OWNER_USER_ID = "U0OWNERID";
const REGULAR_USER_ID = "U0REGULARUSER";
const TEAM_ID = "T0TEAMID";
const OTHER_TEAM_ID = "T0OTHERTEAM";
const CHANNEL_ID = "C0CHANNELID";
const OTHER_CHANNEL_ID = "C0OTHERCHANNEL";
const BOT_ID = "B0BOTID";

function makePolicy(over: Partial<Policy> = {}): Policy {
  return {
    teamIds: [TEAM_ID],
    channelIds: [],
    ownerIds: [OWNER_USER_ID],
    open: false,
    ...over,
  };
}

function slackEvent(over: Partial<IncomingSlackEvent> = {}): IncomingSlackEvent {
  const baseEvent = {
    token: "faketoken",
    team_id: TEAM_ID,
    api_app_id: "A0APPID",
    event: {
      client_msg_id: "client_msg_id",
      type: "message",
      text: `<@${BOT_USER_ID}> how do I install it?`,
      user: REGULAR_USER_ID,
      ts: "123.456",
      team: TEAM_ID,
      channel: CHANNEL_ID,
      event_ts: "123.456",
      channel_type: "channel",
    },
    type: "event_callback",
    event_id: "Ev0EVENTID",
    event_time: 123,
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
  };

  return {
    ...baseEvent,
    ...over,
    event: { ...baseEvent.event, ...over.event },
  };
}

test("admits an owner who mentions the bot and strips the mention (default-deny policy)", () => {
  const p = makePolicy({ open: false });
  const event = slackEvent({
    event: { user: OWNER_USER_ID, text: `<@${BOT_USER_ID}> owner question` },
  });
  assert.deepEqual(admit(event, BOT_USER_ID, p), { question: "owner question" });
});

test("admits a regular user who mentions the bot and strips the mention (open policy)", () => {
  const p = makePolicy({ open: true });
  assert.deepEqual(admit(slackEvent({ event: { user: REGULAR_USER_ID, text: `<@${BOT_USER_ID}> how do I install it?` } }), BOT_USER_ID, p), { question: "how do I install it?" });
  assert.deepEqual(admit(slackEvent({ event: { user: REGULAR_USER_ID, text: `<@${BOT_USER_ID}>   hi   there` } }), BOT_USER_ID, p), {
    question: "hi there",
  });
});

test("only a mention reaches the bot: no mention, no answer", () => {
  const p = makePolicy({ open: true });
  assert.equal(admit(slackEvent({ event: { user: REGULAR_USER_ID, text: "anyone around?" } }), BOT_USER_ID, p), null);
  assert.equal(admit(slackEvent({ event: { user: REGULAR_USER_ID, text: `<@UOTHERID> hi` } }), BOT_USER_ID, p), null);
});

test("denies non-owners when policy is default-deny", () => {
  const p = makePolicy({ open: false });
  assert.equal(admit(slackEvent({ event: { user: REGULAR_USER_ID, text: `<@${BOT_USER_ID}> non-owner question` } }), BOT_USER_ID, p), null);
});

test("open mode admits any member of an allowlisted team, and nothing else changes", () => {
  const openPolicy = makePolicy({ open: true });
  assert.deepEqual(admit(slackEvent({ event: { user: REGULAR_USER_ID, text: `<@${BOT_USER_ID}> regular user question` } }), BOT_USER_ID, openPolicy), { question: "regular user question" });
  assert.equal(admit(slackEvent({ team_id: OTHER_TEAM_ID, event: { team: OTHER_TEAM_ID, user: REGULAR_USER_ID, text: `<@${BOT_USER_ID}> question` } }), BOT_USER_ID, openPolicy), null);
  assert.equal(admit(slackEvent({ event: { user: REGULAR_USER_ID, text: "no mention" } }), BOT_USER_ID, openPolicy), null);
});

test("denies other teams, bots, and disallowed channels", () => {
  const p = makePolicy({ open: true }); // Open policy to test other denials
  assert.equal(admit(slackEvent({ team_id: OTHER_TEAM_ID, event: { team: OTHER_TEAM_ID, user: REGULAR_USER_ID, text: `<@${BOT_USER_ID}> question` } }), BOT_USER_ID, p), null);
  assert.equal(admit(slackEvent({ event: { user: REGULAR_USER_ID, bot_id: BOT_ID, text: `<@${BOT_USER_ID}> question` } }), BOT_USER_ID, p), null);
  assert.equal(admit(slackEvent({ event: { channel: OTHER_CHANNEL_ID, user: REGULAR_USER_ID, text: `<@${BOT_USER_ID}> question` } }), BOT_USER_ID, { ...p, channelIds: [CHANNEL_ID] }), null);
});

test("an empty question after stripping the mention is ignored", () => {
  const p = makePolicy({ open: true });
  assert.equal(admit(slackEvent({ event: { user: REGULAR_USER_ID, text: `<@${BOT_USER_ID}>` } }), BOT_USER_ID, p), null);
});

test("an empty allowlist admits nobody", () => {
  assert.equal(
    admit(slackEvent({ event: { user: REGULAR_USER_ID, text: `<@${BOT_USER_ID}> question` } }), BOT_USER_ID, makePolicy({ teamIds: [], channelIds: [], ownerIds: [], open: false })),
    null,
  );
});
