/** Configuration for one bot instance, read from Worker bindings. No secret values live here. */
import type { RateLimits, SessionScope } from "@wazootech/computer";
import {
  DEFAULT_RECENT_MESSAGES,
  MAX_RECENT_MESSAGES,
  type Policy,
} from "@wazootech/computer/discord";
import type { WorkerEnv } from "./env.ts";
import { readPolicy } from "./policy.ts";

/** BotConfig is the validated runtime configuration for one bot. */
export interface BotConfig {
  readonly name: string;
  readonly system: string;
  readonly token: string;
  readonly policy: Policy;
  readonly limits: RateLimits;
  /** How many earlier messages the agent sees with a mention; 0 turns this off. */
  readonly recentMessages: number;
  readonly sessionScope: SessionScope;
  readonly agent: "llm" | "zo";
  readonly llmApiBase: string;
  readonly llmModel: string;
  readonly log: (...parts: unknown[]) => void;
}

/** A blank value counts as absent, so a cleared setting falls back to its default. */
function setting(value: string | undefined, fallback: string): string {
  const text = value?.trim() ?? "";
  return text === "" ? fallback : text;
}

function readApiBase(value: string | undefined): string {
  const base = setting(value, "https://api.openai.com");
  if (/^https?:\/\/\S+$/u.test(base)) return base;
  throw new Error("LLM_API_BASE must be a web address, such as https://api.openai.com");
}

function readRecentMessages(value = ""): number {
  const text = value.trim();
  if (text === "") return DEFAULT_RECENT_MESSAGES;
  const count = Number(text);
  if (/^\d+$/u.test(text) && count <= MAX_RECENT_MESSAGES) return count;
  throw new Error(
    `DISCORD_RECENT_MESSAGES must be a whole number from 0 to ${String(MAX_RECENT_MESSAGES)}`,
  );
}

function readSessionScope(value = ""): SessionScope {
  const scope = value.trim();
  if (scope === "" || scope === "person") return "person";
  if (scope === "conversation") return "conversation";
  throw new Error('SESSION_SCOPE must be "person" or "conversation"');
}

/** readConfig validates the bindings and returns the configuration the bot needs to start. */
export function readConfig(env: WorkerEnv): BotConfig {
  const name = setting(env.BOT_NAME, "computer");
  const token = env.DISCORD_TOKEN;
  if (token === undefined || token === "") throw new Error("DISCORD_TOKEN is required");
  const agent = env.AGENT_KIND === "zo" ? "zo" : "llm";
  return {
    name,
    system: setting(env.BOT_SYSTEM_PROMPT, "You are a concise, helpful team assistant."),
    token,
    agent,
    llmApiBase: agent === "llm" ? readApiBase(env.LLM_API_BASE) : "",
    llmModel: setting(env.LLM_MODEL, "gpt-4o-mini"),
    policy: readPolicy(env),
    recentMessages: readRecentMessages(env.DISCORD_RECENT_MESSAGES),
    sessionScope: readSessionScope(env.SESSION_SCOPE),
    limits: { gapMs: 2_000, perPersonPerHour: 60, totalPerHour: 1_000 },
    log: (...parts: unknown[]): void => {
      console.log(JSON.stringify({ bot: name, message: parts.map(String).join(" ") }));
    },
  };
}
