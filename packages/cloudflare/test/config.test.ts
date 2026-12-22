import assert from "node:assert/strict";
import { test } from "node:test";
import { readConfig } from "../src/config.ts";
import type { WorkerEnv } from "../src/env.ts";

const GUILD = "111111111111111111";
const OTHER = "222222222222222222";
const CHANNEL = "333333333333333333";
const OWNER = "444444444444444444";

function env(overrides: Record<string, string> = {}): WorkerEnv {
  return {
    BOT_NAME: "computer",
    BOT_SYSTEM_PROMPT: "Be useful.",
    AGENT_KIND: "llm",
    LLM_API_BASE: "https://llm.test",
    LLM_MODEL: "small",
    ZO_AGENT_ID: "",
    DISCORD_GUILD_IDS: `${GUILD}, ${OTHER} ,`,
    DISCORD_ROLE_IDS: "",
    DISCORD_CHANNEL_IDS: CHANNEL,
    DISCORD_OWNER_IDS: OWNER,
    DISCORD_OPEN: "false",
    DISCORD_TOKEN: "secret-token",
    LLM_API_KEY: "secret-key",
    ...overrides,
  } as unknown as WorkerEnv;
}

test("readConfig builds a default-deny policy and does not log the token", () => {
  const original = console.log;
  const lines: string[] = [];
  console.log = (line: string) => lines.push(line);
  try {
    const config = readConfig(env());
    config.log("ready");
    assert.deepEqual(config.policy.guildIds, [GUILD, OTHER]);
    assert.deepEqual(config.policy.channelIds, [CHANNEL]);
    assert.deepEqual(config.policy.ownerIds, [OWNER]);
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

test("the values the setup page asks for are enough to start", () => {
  const config = readConfig({
    DISCORD_TOKEN: "t",
    LLM_API_KEY: "k",
    DISCORD_GUILD_IDS: GUILD,
    DISCORD_OWNER_IDS: OWNER,
    LLM_API_BASE: "https://llm.test",
    LLM_MODEL: "small",
  } as unknown as WorkerEnv);
  assert.deepEqual(
    [config.name, config.agent, config.llmApiBase, config.llmModel],
    ["computer", "llm", "https://llm.test", "small"],
  );
  assert.deepEqual(config.policy.ownerIds, [OWNER]);
  assert.match(config.system, /helpful team assistant/u);
});

test("a deployment that sets every older variable keeps its values", () => {
  const config = readConfig(env({ BOT_NAME: "data", AGENT_KIND: "zo", DISCORD_OPEN: "true" }));
  assert.deepEqual([config.name, config.system, config.agent], ["data", "Be useful.", "zo"]);
  assert.equal(config.policy.open, true);
});

test("blank model settings use the defaults, and a wrong address fails by name", () => {
  const config = readConfig(env({ LLM_API_BASE: "", LLM_MODEL: " " }));
  assert.deepEqual([config.llmApiBase, config.llmModel], ["https://api.openai.com", "gpt-4o-mini"]);
  const autofilled = env({ LLM_API_BASE: "someone@example.com" });
  assert.throws(() => readConfig(autofilled), /^Error: LLM_API_BASE must be a web address/u);
});
