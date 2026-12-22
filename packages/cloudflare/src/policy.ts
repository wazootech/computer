/** Reads who may use the bot from the Worker's settings, and refuses values that cannot work. */
import type { Policy } from "@wazootech/computer/discord";
import type { WorkerEnv } from "./env.ts";

type IdSetting =
  "DISCORD_GUILD_IDS" | "DISCORD_ROLE_IDS" | "DISCORD_CHANNEL_IDS" | "DISCORD_OWNER_IDS";

const DISCORD_ID = /^\d{17,20}$/u;

/** readIds returns the comma-separated Discord IDs in one setting; blank or absent means none. */
export function readIds(env: Partial<WorkerEnv>, setting: IdSetting): readonly string[] {
  const ids = (env[setting] ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part.length > 0);
  const wrong = ids.findIndex((id) => !DISCORD_ID.test(id));
  if (wrong === -1) return ids;
  // The value stays out of the message: a browser may have filled in a password here.
  throw new Error(
    `${setting} must be Discord IDs of 17 to 20 digits, separated by commas; entry ${String(wrong + 1)} is not one. If you do not need this setting, remove it or leave it blank.`,
  );
}

/** readPolicy reads the allowlists. Everything absent means nobody is answered. */
export function readPolicy(env: Partial<WorkerEnv>): Policy {
  return {
    guildIds: readIds(env, "DISCORD_GUILD_IDS"),
    roleIds: readIds(env, "DISCORD_ROLE_IDS"),
    channelIds: readIds(env, "DISCORD_CHANNEL_IDS"),
    ownerIds: readIds(env, "DISCORD_OWNER_IDS"),
    open: env.DISCORD_OPEN === "true",
  };
}

/** nobodyWarning says why a policy answers nobody, or returns undefined when it can answer. */
export function nobodyWarning(policy: Policy): string | undefined {
  if (policy.guildIds.length === 0)
    return "WARNING: the bot will not answer anyone: DISCORD_GUILD_IDS is blank. Set it to your Discord server's ID.";
  if (!policy.open && policy.ownerIds.length === 0 && policy.roleIds.length === 0)
    return 'WARNING: the bot will not answer anyone: set DISCORD_OWNER_IDS to the user IDs that may use it, DISCORD_ROLE_IDS to role IDs, or DISCORD_OPEN to "true" for everyone in the server.';
  return undefined;
}
