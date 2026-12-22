type GeneratedVar =
  | "BOT_NAME"
  | "BOT_SYSTEM_PROMPT"
  | "AGENT_KIND"
  | "LLM_API_BASE"
  | "LLM_MODEL"
  | "ZO_AGENT_ID"
  | "DISCORD_GUILD_IDS"
  | "DISCORD_ROLE_IDS"
  | "DISCORD_CHANNEL_IDS"
  | "DISCORD_OWNER_IDS"
  | "DISCORD_OPEN"
  | "DISCORD_RECENT_MESSAGES"
  | "SESSION_SCOPE";

/** Secret bindings are not generated from wrangler.jsonc, so they are named here. */
export interface SecretBindings {
  readonly DISCORD_TOKEN?: string;
  readonly LLM_API_KEY?: string;
  readonly ZO_WORKSPACE_ID?: string;
  readonly ZO_SYSTEM_API_CLIENT_ID?: string;
  readonly ZO_SYSTEM_API_CLIENT_SECRET?: string;
  readonly ADMIN_TOKEN?: string;
}

/** WorkerEnv widens the generated literal vars and adds deploy-time secrets. */
export interface WorkerEnv extends Omit<Env, GeneratedVar>, SecretBindings {
  BOT_NAME: string;
  BOT_SYSTEM_PROMPT: string;
  AGENT_KIND: string;
  LLM_API_BASE: string;
  LLM_MODEL: string;
  ZO_AGENT_ID: string;
  DISCORD_GUILD_IDS: string;
  DISCORD_ROLE_IDS: string;
  DISCORD_CHANNEL_IDS: string;
  DISCORD_OWNER_IDS: string;
  DISCORD_OPEN: string;
  /** Absent in a deployment made before these two settings existed. */
  DISCORD_RECENT_MESSAGES?: string;
  SESSION_SCOPE?: string;
}
