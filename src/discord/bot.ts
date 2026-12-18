/**
 * The Discord transport: one Gateway socket for one bot application. It admits mentions under a
 * default-deny policy and hands each one to an answerer. The answerer, and so the agent and the
 * stores, come from the caller; this file knows only Discord.
 *
 * The application needs the Message Content intent, which makes a mention's text readable.
 */
import type { Ask } from "../answer.ts";
import { createRateLimiter, type RateLimits } from "../rate-limit.ts";
import type { IncomingMessage, Policy } from "./discord-policy.ts";
import { createRest } from "./discord-rest.ts";
import { startGateway } from "./gateway-client.ts";
import { createMessageHandler } from "./handler.ts";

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
  const handle = createMessageHandler({
    policy: options.policy,
    limiter: createRateLimiter(options.limits),
    rest: createRest({ token: options.token, base: options.apiBase }),
    ask: options.ask,
    log,
    botUserId: () => botUserId,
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
    onMessage: (message) => {
      const incoming = message as IncomingMessage | null;
      if (incoming !== null && typeof incoming.id === "string") void handle(incoming);
    },
  });
}
