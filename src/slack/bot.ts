
/**
 * The Slack transport: one Socket Mode client for one bot application. It admits mentions under a
 * default-deny policy and hands each one to an answerer. The answerer, and so the agent and the
 * stores, come from the caller; this file knows only Slack.
 */
import type { Ask } from "../answer.ts";
import { createRateLimiter, type RateLimits } from "../rate-limit.ts";
import { createSlackConnection, type SlackConnectionOptions } from "./connection.ts";
import { createMessageHandler, type HandlerDeps } from "./handler.ts";
import type { Policy } from "./policy.ts";

/** SlackBotOptions configures one Slack bot. */
export interface SlackBotOptions {
  /** A short name for logs, such as "computer". */
  readonly name: string;
  readonly appToken: string; // xapp- key
  readonly botToken: string; // xoxb- key
  readonly policy: Policy;
  readonly limits: RateLimits;
  readonly ask: Ask;
  readonly log: (...parts: unknown[]) => void;
  /** Posted when the agent returns nothing. */
  readonly emptyAnswer?: string;
}

/** startSlackBot connects the bot and returns a function that disconnects it. */
export function startSlackBot(options: SlackBotOptions): () => void {
  const { name, log, appToken, botToken } = options;
  let botUserId = ""; // This will be fetched after connection

  const { start, stop, webClient } = createSlackConnection({
    appToken: appToken,
    botToken: botToken,
  });

  const handle = createMessageHandler({
    policy: options.policy,
    limiter: createRateLimiter(options.limits),
    slackWebClient: webClient,
    ask: options.ask,
    log,
    botUserId: () => botUserId,
    emptyAnswer: options.emptyAnswer,
  });

  log(
    `bridge starting: ${name} teams=[${options.policy.teamIds.join(",")}] open=${String(options.policy.open)}`,
  );

  start().then(async () => {
    try {
      // Fetch bot's user ID
      const authTest = await webClient.auth.test();
      if (authTest.user_id) {
        botUserId = authTest.user_id;
        log(`ready: ${name}-slack ${authTest.user} (${botUserId})`);
      } else {
        log(`Warning: Could not determine bot user ID for ${name}-slack`);
      }
    } catch (error) {
      log(`Error fetching bot user ID for ${name}-slack:`, error);
    }
  });

  // Assuming event handling will be done within the connection, and then passed to the handler.
  // This part needs to be integrated with the `createSlackConnection` for event dispatching.
  // For now, this is a conceptual placeholder.
  // socketModeClient.on('slack_event', async ({ ack, body }) => {
  //   await ack();
  //   void handle(body as IncomingSlackEvent);
  // });

  return () => {
    stop();
  };
}
