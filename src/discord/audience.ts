/**
 * Decides whether everyone in a server can read a channel. History uses it to keep private
 * conversations out of public ones, so anything it cannot confirm counts as private.
 */
import type { Audience } from "../history.ts";
import type { IncomingMessage } from "./discord-policy.ts";

const VIEW_CHANNEL = 1n << 10n;
const PUBLIC_THREADS = [10, 11]; // an announcement thread and a public thread
const PRIVATE_THREAD = 12;
const CACHE_MS = 60_000;

interface Channel {
  readonly type?: number;
  readonly parent_id?: string | null;
  readonly permission_overwrites?: readonly {
    readonly id: string;
    readonly allow: string;
    readonly deny: string;
  }[];
}

interface Role {
  readonly id: string;
  readonly permissions: string;
}

/** AudienceDeps is what the audience reader needs. */
export interface AudienceDeps {
  /** GETs a Discord API path and returns the parsed body. */
  readonly get: (path: string) => Promise<unknown>;
  readonly log: (...parts: unknown[]) => void;
  readonly now?: () => number;
}

/** createAudienceReader returns a function that says who can read a message. It never rejects. */
export function createAudienceReader({ get, log, now = Date.now }: AudienceDeps) {
  const cache = new Map<string, { readonly audience: Audience; readonly until: number }>();

  async function read(guildId: string, channelId: string): Promise<Audience> {
    let channel = (await get(`/channels/${channelId}`)) as Channel;
    if (channel.type === PRIVATE_THREAD) return "private";
    if (PUBLIC_THREADS.includes(channel.type ?? -1)) {
      if (!channel.parent_id) return "private";
      channel = (await get(`/channels/${channel.parent_id}`)) as Channel; // its rules apply
    }
    const roles = (await get(`/guilds/${guildId}/roles`)) as readonly Role[];
    // The role that everyone holds has the server's own id.
    const everyone = roles.find(({ id }) => id === guildId);
    const rules = channel.permission_overwrites;
    if (everyone === undefined || rules === undefined) return "private";
    const rule = rules.find(({ id }) => id === guildId);
    const allowed =
      (BigInt(everyone.permissions) & ~BigInt(rule?.deny ?? 0)) | BigInt(rule?.allow ?? 0);
    return (allowed & VIEW_CHANNEL) === 0n ? "private" : "public";
  }

  return async function readAudience(message: IncomingMessage): Promise<Audience> {
    const { guild_id: guildId, channel_id: channelId } = message;
    if (guildId === undefined) return "private";
    const known = cache.get(channelId);
    if (known !== undefined && known.until > now()) return known.audience;
    try {
      const audience = await read(guildId, channelId);
      cache.set(channelId, { audience, until: now() + CACHE_MS });
      return audience;
    } catch (error) {
      const why = error instanceof Error ? error.message : String(error);
      log(`could not tell who reads ${channelId}, treating it as private: ${why}`);
      return "private";
    }
  };
}

/** messageLink is the address that opens a message in Discord. */
export function messageLink(message: IncomingMessage): string {
  return `https://discord.com/channels/${message.guild_id ?? "@me"}/${message.channel_id}/${message.id}`;
}
