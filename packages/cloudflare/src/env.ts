/** Settings are the non-secret variables. Only a few are in wrangler.jsonc; the rest are optional. */
export interface Settings {
  readonly BOT_NAME?: string;
  readonly BOT_SYSTEM_PROMPT?: string;
  readonly AGENT_KIND?: string;
  readonly LLM_API_BASE?: string;
  readonly LLM_MODEL?: string;
  readonly ZO_AGENT_ID?: string;
  readonly DISCORD_GUILD_IDS?: string;
  readonly DISCORD_ROLE_IDS?: string;
  readonly DISCORD_CHANNEL_IDS?: string;
  readonly DISCORD_OWNER_IDS?: string;
  readonly DISCORD_OPEN?: string;
  readonly DISCORD_RECENT_MESSAGES?: string;
  readonly SESSION_SCOPE?: string;
}

/** SecretBindings are set at deploy time or later, never in wrangler.jsonc. */
export interface SecretBindings {
  readonly DISCORD_TOKEN?: string;
  readonly LLM_API_KEY?: string;
  readonly ZO_WORKSPACE_ID?: string;
  readonly ZO_SYSTEM_API_CLIENT_ID?: string;
  readonly ZO_SYSTEM_API_CLIENT_SECRET?: string;
  readonly ADMIN_TOKEN?: string;
}

/**
 * WorkerEnv takes only the Durable Object from the generated Env. `wrangler types` also lists
 * whatever is in .dev.vars, so the generated variables differ from one machine to the next.
 */
export interface WorkerEnv extends Pick<Env, "BOT">, Settings, SecretBindings {}
