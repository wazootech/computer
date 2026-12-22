import assert from "node:assert/strict";
import { test } from "node:test";
import { readConfig, splitIds } from "../src/config.ts";
import type { WorkerEnv } from "../src/env.ts";

function env(overrides: Record<string, string> = {}): WorkerEnv {
  return {
    BOT_NAME: "computer",
    BOT_SYSTEM_PROMPT: "Be useful.",
    AGENT_KIND: "llm",
    LLM_API_BASE: "https://llm.test",
    LLM_MODEL: "small",
    ZO_AGENT_ID: "",
    DISCORD_GUILD_IDS: "1, 2 ,",
    DISCORD_ROLE_IDS: "",
    DISCORD_CHANNEL_IDS: "9",
    DISCORD_OWNER_IDS: "42",
    DISCORD_OPEN: "false",
    DISCORD_TOKEN: "secret-token",
    LLM_API_KEY: "secret-key",
    ...overrides,
  } as unknown as WorkerEnv;
}

test("comma-separated bindings become trimmed id lists", () => {
  assert.deepEqual(splitIds("1, 2 ,"), ["1", "2"]);
  assert.deepEqual(splitIds(undefined), []);
});

test("readConfig builds a default-deny policy and does not log the token", () => {
  const original = console.log;
  const lines: string[] = [];
  console.log = (line: string) => lines.push(line);
  try {
    const config = readConfig(env());
    config.log("ready");
    assert.deepEqual(config.policy.guildIds, ["1", "2"]);
    assert.deepEqual(config.policy.channelIds, ["9"]);
    assert.deepEqual(config.policy.ownerIds, ["42"]);
    assert.equal(config.policy.open, false);
    assert.equal(config.agent, "llm");
    assert.equal(lines.length, 1);
    assert.match(lines[0] ?? "", /"bot":"computer"/u);
    assert.doesNotMatch(lines[0] ?? "", /secret-token/u);
  } finally {
    console.log = original;
  }
});

test("readConfig fails early when the bot token is missing", () => {
  assert.throws(() => readConfig(env({ DISCORD_TOKEN: "" })), /DISCORD_TOKEN is required/u);
});

test("the agent sees 10 earlier messages and each person has a session unless configured", () => {
  const defaults = readConfig(env());
  assert.deepEqual([defaults.recentMessages, defaults.sessionScope], [10, "person"]);
  const set = readConfig(env({ DISCORD_RECENT_MESSAGES: "0", SESSION_SCOPE: "conversation" }));
  assert.deepEqual([set.recentMessages, set.sessionScope], [0, "conversation"]);
});

test("a mistyped setting fails at startup instead of being ignored", () => {
  for (const value of ["-1", "1.5", "101", "ten"])
    assert.throws(() => readConfig(env({ DISCORD_RECENT_MESSAGES: value })), /0 to 100/u);
  assert.throws(() => readConfig(env({ SESSION_SCOPE: "shared" })), /SESSION_SCOPE must be/u);
});
