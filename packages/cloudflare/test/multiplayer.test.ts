/** Runs the template's settings and the published package against a fake Discord and a fake model. */
import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { test } from "node:test";
import { createAnswerer } from "@wazootech/computer";
import { startDiscordBot } from "@wazootech/computer/discord";
import { createAgent } from "../src/agent.ts";
import { readConfig } from "../src/config.ts";
import type { WorkerEnv } from "../src/env.ts";

const GUILD = "111111111111111111";
const CHANNEL = "222222222222222222";
const BOT = "900000000000000000";
const ana = { id: "444444444444444441", global_name: "Ana" };
const bo = { id: "444444444444444442", global_name: "Bo" };
const guest = { id: "444444444444444443", global_name: "Guest" };

interface Post {
  readonly id: string;
  readonly author: object;
  readonly content: string;
}

/** Starts a local server that answers with what `reply` returns, and gives its address. */
async function serve(reply: (method: string, url: URL, body: string) => unknown) {
  const server: Server = createServer((request, response) => {
    let body = "";
    request.on("data", (chunk: Buffer) => (body += chunk.toString()));
    request.on("end", () => {
      const url = new URL(request.url ?? "", "http://local.test");
      response.end(JSON.stringify(reply(request.method ?? "", url, body)));
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`;
  return { address, close: () => server.close() };
}

/** Starts a bot from the setup form's fields. `extra` adds settings from the README. */
async function startTemplate(extra: Partial<WorkerEnv> = {}) {
  const channel: Post[] = [];
  const prompts: string[] = [];
  let nextId = 100;
  const add = (author: object, content: string) => {
    const post = { id: String(nextId++), channel_id: CHANNEL, guild_id: GUILD, type: 0 };
    const message = { ...post, author, content };
    channel.push(message);
    return message;
  };
  const model = await serve((_method, url, body) => {
    assert.equal(url.pathname, "/v1/chat/completions");
    const { messages } = JSON.parse(body) as { messages: { content: string }[] };
    prompts.push(messages.at(-1)?.content ?? "");
    return { choices: [{ message: { content: "Friday.\n<memory></memory>" } }] };
  });
  const discord = await serve((method, url, body) => {
    if (method === "GET") {
      const before = Number(url.searchParams.get("before"));
      const older = channel.filter(({ id }) => Number(id) < before).toReversed();
      return older.slice(0, Number(url.searchParams.get("limit")));
    }
    if (url.pathname.endsWith("/messages"))
      add({ id: BOT, bot: true }, (JSON.parse(body) as { content: string }).content);
    return {};
  });

  const form = {
    DISCORD_TOKEN: "token",
    LLM_API_KEY: "key",
    DISCORD_GUILD_IDS: GUILD,
    DISCORD_OWNER_IDS: `${ana.id}, ${bo.id}`,
    LLM_API_BASE: model.address,
    LLM_MODEL: "gpt-6-luna",
  };
  const env = { ...form, ...extra } as WorkerEnv;
  const config = readConfig(env);
  const RealSocket = globalThis.WebSocket;
  let deliver: (frame: object) => void = () => undefined;
  class FakeSocket {
    onmessage: ((event: { data: string }) => void) | null = null;
    constructor() {
      deliver = (frame) => this.onmessage?.({ data: JSON.stringify(frame) });
    }
    send(): void {}
    close(): void {}
  }
  globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket;
  const sessions = new Map<string, string>();
  const log = (): void => undefined;
  const stop = startDiscordBot({
    ...config,
    limits: { ...config.limits, gapMs: 0 },
    apiBase: discord.address,
    log,
    ask: createAnswerer({
      agent: createAgent(config, env),
      sessions: { get: (key) => sessions.get(key), set: (key, id) => void sessions.set(key, id) },
      sessionScope: config.sessionScope,
      log,
    }),
  });
  deliver({ op: 10, d: { heartbeat_interval: 1_000_000 } });
  const ready = { session_id: "s", user: { id: BOT, username: "bot" }, guilds: [{ id: GUILD }] };
  deliver({ op: 0, s: 1, t: "READY", d: ready });

  /** Mentions the bot and returns what the model was sent, or undefined when nobody answered. */
  async function mention(author: object, content: string): Promise<string | undefined> {
    const asked = prompts.length;
    const posts = channel.length + 2;
    deliver({ op: 0, s: 2, t: "MESSAGE_CREATE", d: add(author, `<@${BOT}> ${content}`) });
    for (let i = 0; channel.length < posts && i < 30; i++)
      await new Promise((resolve) => setTimeout(resolve, 10));
    return prompts[asked];
  }
  const close = (): void => {
    stop();
    globalThis.WebSocket = RealSocket;
    model.close();
    discord.close();
  };
  return { add, mention, close };
}

test("Bo follows up on Ana's question without repeating it", async () => {
  const bot = await startTemplate();
  try {
    await bot.mention(ana, "When is the launch?");
    const prompt = (await bot.mention(bo, "are you sure?")) ?? "";
    assert.match(prompt, /"from":"Ana".*When is the launch\?/u);
    assert.match(prompt, /"by":"you","text":"Friday\."/u);
  } finally {
    bot.close();
  }
});

test("the agent sees the last 10 messages, or the number you set, or none", async () => {
  for (const [setting, expected] of [
    [undefined, 10],
    ["3", 3],
    ["0", 0],
  ] as const) {
    const bot = await startTemplate({ DISCORD_RECENT_MESSAGES: setting });
    try {
      for (let i = 1; i <= 12; i++) bot.add(guest, `note ${String(i)}.`);
      const prompt = (await bot.mention(bo, "what did I miss?")) ?? "";
      assert.match(prompt, /what did I miss\?/u);
      assert.equal(prompt.match(/note \d+\./gu)?.length ?? 0, expected);
      assert.equal(prompt.includes("note 12."), expected > 0);
    } finally {
      bot.close();
    }
  }
});

test("only listed people get answers until the bot is opened to the server", async () => {
  const closed = await startTemplate();
  try {
    assert.equal(await closed.mention(guest, "hello?"), undefined);
  } finally {
    closed.close();
  }
  const open = await startTemplate({ DISCORD_OPEN: "true" });
  try {
    assert.match((await open.mention(guest, "hello?")) ?? "", /hello\?/u);
  } finally {
    open.close();
  }
});
