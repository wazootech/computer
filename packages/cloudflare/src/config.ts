/** Configuration for one bot instance, read from Worker bindings. No secret values live here. */
import type { RateLimits, SessionScope } from "@wazootech/computer";
import {
  DEFAULT_RECENT_MESSAGES,
  MAX_RECENT_MESSAGES,
  type Policy,
} from "@wazootech/computer/discord";
import type { WorkerEnv } from "./env.ts";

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

/** splitIds reads a comma-separated binding into a trimmed, non-empty list. */
export function splitIds(value: string | undefined): readonly string[] {
  return (value ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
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
  const name = env.BOT_NAME;
  if (name === undefined || name === "") throw new Error("BOT_NAME is required");
  const token = env.DISCORD_TOKEN;
  if (token === undefined || token === "") throw new Error("DISCORD_TOKEN is required");
  const agent = env.AGENT_KIND === "zo" ? "zo" : "llm";
  return {
    name,
    system: env.BOT_SYSTEM_PROMPT ?? "You are a concise, helpful team assistant.",
    token,
    agent,
    llmApiBase: env.LLM_API_BASE ?? "https://api.openai.com",
    llmModel: env.LLM_MODEL ?? "gpt-4o-mini",
    policy: {
      guildIds: splitIds(env.DISCORD_GUILD_IDS),
      roleIds: splitIds(env.DISCORD_ROLE_IDS),
      channelIds: splitIds(env.DISCORD_CHANNEL_IDS),
      ownerIds: splitIds(env.DISCORD_OWNER_IDS),
      open: env.DISCORD_OPEN === "true",
    },
    recentMessages: readRecentMessages(env.DISCORD_RECENT_MESSAGES),
    sessionScope: readSessionScope(env.SESSION_SCOPE),
    limits: { gapMs: 2_000, perPersonPerHour: 60, totalPerHour: 1_000 },
    log: (...parts: unknown[]): void => {
      console.log(JSON.stringify({ bot: name, message: parts.map(String).join(" ") }));
    },
  };
}
