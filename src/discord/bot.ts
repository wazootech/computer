/**
 * The Discord transport: one Gateway socket for one bot application. It admits mentions under a
 * default-deny policy and hands each one to an answerer. The answerer, and so the agent and the
 * stores, come from the caller; this file knows only Discord.
 *
 * The application needs the Message Content intent: Discord refuses the connection without it, and
 * it makes earlier messages readable, which do not mention the bot.
 */
import type { Ask } from "../answer.ts";
import { createRateLimiter, type RateLimits } from "../rate-limit.ts";
import { createAudienceReader } from "./audience.ts";
import { createCatchUp } from "./catch-up.ts";
import type { IncomingMessage, Policy } from "./discord-policy.ts";
import { createRest } from "./discord-rest.ts";
import { startGateway } from "./gateway-client.ts";
import { createMessageHandler } from "./handler.ts";
import { createHistoryReader, DEFAULT_RECENT_MESSAGES } from "./history.ts";
import { createParentReader } from "./threads.ts";
import type { Wording } from "./wording.ts";

// GUILDS | GUILD_MESSAGES | MESSAGE_CONTENT (privileged: enable it on the application).
const INTENTS = (1 << 0) | (1 << 9) | (1 << 15);

/** DiscordBotOptions configures one Discord bot. */
export interface DiscordBotOptions {
  /** A short name for logs, such as "computer". */
  readonly name: string;
  readonly token: string;
  readonly policy: Policy;
  readonly limits: RateLimits;
  readonly ask: Ask;
  /**
   * How many earlier messages from the same channel or thread the agent sees, from 0 to 100, plus
   * the message being replied to. Defaults to 10; 0 turns both off.
   */
  readonly recentMessages?: number;
  /**
   * Link prefixes the bot may post, such as "https://github.com/my-org/". Other links become plain
   * text, and no link gets a preview. Set this for an agent that can read private data. Without
   * it, every link is allowed.
   */
  readonly trustedLinks?: readonly string[];
  /** The lines the bot posts without asking the agent. Defaults apply to any left out. */
  readonly wording?: Partial<Wording>;
  readonly log: (...parts: unknown[]) => void;
  /** IDENTIFY os value; defaults to the host platform, or "cloudflare" in Workers. */
  readonly platform?: string;
  /** Overrides for tests. */
  readonly gatewayUrl?: string;
  readonly apiBase?: string;
}

/** startDiscordBot connects the bot and returns a function that disconnects it. */
export function startDiscordBot(options: DiscordBotOptions): () => void {
  const { name, log } = options;
  let botUserId = "";
  const rest = createRest({
    token: options.token,
    base: options.apiBase,
    trustedLinks: options.trustedLinks,
  });
  const handle = createMessageHandler({
    policy: options.policy,
    limiter: createRateLimiter(options.limits),
    rest,
    ask: options.ask,
    readRecent: createHistoryReader({
      get: rest.get,
      limit: options.recentMessages ?? DEFAULT_RECENT_MESSAGES,
      botUserId: () => botUserId,
      log,
      notesNotice: options.wording?.notesNotice,
    }),
    readParent: createParentReader({ get: rest.get, log }),
    wording: options.wording,
    readAudience: createAudienceReader({ get: rest.get, log }),
    log,
    botUserId: () => botUserId,
  });
  const catchUp = createCatchUp({
    get: rest.get,
    policy: options.policy,
    botUserId: () => botUserId,
    onMessage: (message) => void handle(message),
    log,
  });
  log(
    `bridge starting: ${name} guilds=[${options.policy.guildIds.join(",")}] open=${String(options.policy.open)}`,
  );
  return startGateway({
    token: options.token,
    intents: INTENTS,
    url: options.gatewayUrl ?? "wss://gateway.discord.gg/?v=10&encoding=json",
    platform: options.platform,
    log,
    onReady: (ready) => {
      botUserId = ready.userId;
      log(`ready: ${name}-discord ${ready.username}#${ready.userId}`);
      if (ready.guildIds.length === 0) {
        log("READY reports no guilds: invite the application to a server with the bot scope");
      }
    },
    onGap: (since) => void catchUp(since),
    onMessage: (message) => {
      const incoming = message as IncomingMessage | null;
      if (incoming !== null && typeof incoming.id === "string") void handle(incoming);
    },
  });
}
