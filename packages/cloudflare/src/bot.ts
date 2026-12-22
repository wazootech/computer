/** The Durable Object that owns one bot's Gateway socket, session and notes. */
import { createAnswerer } from "@wazootech/computer";
import { startDiscordBot } from "@wazootech/computer/discord";
import { DurableObject } from "cloudflare:workers";
import { createAgent } from "./agent.ts";
import { readConfig } from "./config.ts";
import type { WorkerEnv } from "./env.ts";
import { nobodyWarning } from "./policy.ts";
import { createDurableStores } from "./stores.ts";

/** ComputerBot is one coordination point: one socket, one queue, one set of stores. */
export class ComputerBot extends DurableObject<WorkerEnv> {
  private stop: (() => void) | undefined;

  /** The constructor creates the schema before any other method can run. */
  constructor(ctx: DurableObjectState, env: WorkerEnv) {
    super(ctx, env);
    ctx.blockConcurrencyWhile(async () => {
      createDurableStores(ctx);
    });
  }

  /** ensureStarted connects the bot once. A periodic caller gets it back up after eviction. */
  async ensureStarted(): Promise<void> {
    if (this.stop !== undefined) return;
    const config = readConfig(this.env);
    const warning = nobodyWarning(config.policy);
    if (warning !== undefined) config.log(warning);
    const stores = createDurableStores(this.ctx);
    const ask = createAnswerer({
      agent: createAgent(config, this.env),
      sessions: stores.sessions,
      memory: stores.memory,
      sessionScope: config.sessionScope,
      log: config.log,
    });
    this.stop = startDiscordBot({
      name: config.name,
      token: config.token,
      policy: config.policy,
      limits: config.limits,
      recentMessages: config.recentMessages,
      ask,
      log: config.log,
      platform: "cloudflare",
    });
    config.log("bot is running in a Durable Object");
  }
}
