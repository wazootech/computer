/**
 * Reads the messages sent while the bot was disconnected. Discord replays them when it accepts a
 * resume; when it starts a new session instead, nothing else would bring them back.
 */
import { admit, type IncomingMessage, type Policy } from "./discord-policy.ts";

const MAX_AGE_MS = 10 * 60_000;
const MAX_CHANNELS = 20;
const MAX_MESSAGES = 50;
const MARGIN_MS = 5_000; // our clock and Discord's may differ
const DISCORD_EPOCH = 1_420_070_400_000;

/** CatchUpDeps is what catching up needs. */
export interface CatchUpDeps {
  /** GETs a Discord API path and returns the parsed body. */
  readonly get: (path: string) => Promise<unknown>;
  readonly policy: Policy;
  readonly botUserId: () => string;
  /** Receives each missed message that asks the bot something, oldest first. */
  readonly onMessage: (message: IncomingMessage) => void;
  readonly log: (...parts: unknown[]) => void;
  readonly now?: () => number;
}

interface Channel {
  readonly id: string;
  readonly last_message_id?: string | null;
}

/** createCatchUp returns a function that reads what was sent since a time. It never rejects. */
export function createCatchUp(deps: CatchUpDeps) {
  const { get, policy, log, now = Date.now } = deps;

  /** Returns the messages in one channel that ask the bot something, from people it may answer. */
  async function read(guildId: string, channel: Channel, after: bigint) {
    const path = `/channels/${channel.id}/messages?after=${String(after)}&limit=${String(MAX_MESSAGES)}`;
    const found = (await get(path)) as IncomingMessage[];
    const asked = found
      .map((message) => ({ ...message, guild_id: guildId }))
      .filter((message) =>
        admit(message, deps.botUserId(), { ...policy, channelIds: [], open: true }),
      );
    if (policy.open) return asked;
    // Messages read this way come without the author's roles.
    return Promise.all(
      asked.map(async (message) => {
        const who = `/guilds/${guildId}/members/${message.author?.id ?? ""}`;
        const member = await get(who).catch((error: unknown) => {
          // They may have left. Without roles only a listed owner is answered; others still are.
          log(`could not read the roles of ${message.author?.id ?? ""}: ${String(error)}`);
        });
        return { ...message, member: member as IncomingMessage["member"] };
      }),
    );
  }

  async function readGuild(guildId: string, after: bigint): Promise<IncomingMessage[]> {
    const [channels, active] = await Promise.all([
      get(`/guilds/${guildId}/channels`) as Promise<Channel[]>,
      get(`/guilds/${guildId}/threads/active`) as Promise<{ threads: Channel[] }>,
    ]);
    const busy = [...channels, ...active.threads]
      .filter(({ last_message_id: last }) => last && BigInt(last) > after)
      .slice(0, MAX_CHANNELS);
    const reads = busy.map((channel) =>
      read(guildId, channel, after).catch((error: unknown) => {
        // Usually a channel the bot cannot see.
        log(`could not read missed messages in ${channel.id}: ${String(error)}`);
        return [];
      }),
    );
    return (await Promise.all(reads)).flat();
  }

  return async function catchUp(since: number): Promise<void> {
    const start = Math.max(since - MARGIN_MS, now() - MAX_AGE_MS);
    const after = BigInt(start - DISCORD_EPOCH) << 22n; // a message id starts with its time
    try {
      const found = await Promise.all(policy.guildIds.map((id) => readGuild(id, after)));
      const missed = found.flat().toSorted((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
      log(`caught up: ${String(missed.length)} question(s) since ${new Date(start).toISOString()}`);
      for (const message of missed) deps.onMessage(message);
    } catch (error) {
      log(`could not catch up on missed messages: ${String(error)}`);
    }
  };
}
