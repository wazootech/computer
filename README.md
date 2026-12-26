# Computer

Computer is an open source, platform-agnostic runtime for team AI agents: a
shared assistant that lives in your chat, remembers what it learns, and can be
run by any team.

The runtime is published on npm as `@wazootech/computer`. The remaining plan is in this repository's issues.

- **Owner:** [@EthanThatOneKid](https://github.com/EthanThatOneKid)
- **Setup, check, and test:** `pnpm install --frozen-lockfile && pnpm run format:check && pnpm run lint && pnpm run typecheck && pnpm test`

## Use it as a library

Run it on any host that stays on, with a disk for its memory. Wazoo runs its own three Discord bots this way.

```sh
npm install @wazootech/computer@next
```

It has no dependencies and runs on Node.js 22 or later, Bun and Deno. This is a whole Discord bot:

```ts
import {
  createAnswerer,
  createFileHistoryStore,
  createFileMemoryStore,
  createFileSessionStore,
} from "@wazootech/computer";
import { startDiscordBot } from "@wazootech/computer/discord";
import { createHttpAgent } from "@wazootech/computer/http";

const log = console.log;

const agent = createHttpAgent({
  id: "my-bot",
  apiBase: "https://api.openai.com",
  apiKey: process.env.LLM_API_KEY ?? "",
  model: "gpt-6-luna",
  system: "You are a concise, helpful team assistant.",
});

startDiscordBot({
  name: "my-bot",
  token: process.env.DISCORD_TOKEN ?? "",
  // Nobody gets an answer until you list your server, and the people or roles that may ask.
  policy: {
    guildIds: ["YOUR_SERVER_ID"],
    ownerIds: ["YOUR_USER_ID"],
    roleIds: [],
    channelIds: [],
    open: false,
  },
  limits: { gapMs: 2_000, perPersonPerHour: 60, totalPerHour: 1_000 },
  ask: createAnswerer({
    agent,
    sessions: createFileSessionStore("./data/sessions.json", log),
    memory: createFileMemoryStore("./data/notes"),
    history: createFileHistoryStore("./data/history"),
    log,
  }),
  log,
});
```

To create the Discord application and find the IDs, follow steps 1 to 5 of the [template's guide](packages/cloudflare/README.md#set-up-a-bot).

## Deploy to Cloudflare instead

If you would rather not run a host, the [Cloudflare template](packages/cloudflare/README.md) deploys a Discord bot with one click. A Durable Object holds the connection to Discord, the notes and the sessions. It works with any OpenAI-compatible chat API or with Zo, and answers nobody until you list who may ask. It does not keep a history of past conversations yet.

## How it fits together

A bot is three parts behind small interfaces in `src/`:

- **Agent** (`agent.ts`): whatever answers a message. Adapters wrap a hosted agent API or a model. Zo is in `src/zo/`.
- **Stores** (`memory.ts`, `history.ts`, `file-stores.ts`, `file-history.ts`): per-person notes, past conversations and session ids. File-backed stores work with no setup.
- **Transport**: how people reach the bot. Discord is in `src/discord/`. It admits a message and calls the answerer (`answer.ts`).

## Links

Discord fetches the links in a message to build previews, without a click. If someone tricks an agent into writing private data into a link, that data leaves with the fetch. For an agent that can read anything private, set `trustedLinks` on `startDiscordBot`:

```js
trustedLinks: ["https://github.com/my-org/"];
```

Links under those addresses stay links. All others become plain text, and previews are off.

## When the bot answers

The bot answers a message that mentions it, or that replies to one of its messages. The policy decides who may ask. When `channelIds` lists a channel, its threads are included.

If the connection to Discord drops, the bot reads what it missed, up to 10 minutes back, and answers it. It does not do this after a restart.

The bot says a few lines without asking the agent, such as when someone asks too fast. Set `wording` on `startDiscordBot` to replace them.

## Memory

Memory is plain Markdown on disk, so it works on any machine with a file system. Give each bot its own folder. The files are personal data: keep them out of git, and back them up.

```text
data/
  notes/<person>.md               what the bot knows about a person
  history/<person>/2026-12.md     one line for each past exchange
  sessions.json                   which agent session continues which conversation
```

The agent sees only what it needs, in steps:

1. **Every question** comes with the person's notes and their last 5 history entries, from any channel.
1. **When that is not enough**, the agent searches the whole history once and gets up to 10 matches.
1. **For the full message**, each entry has a link to it.

- **Private channels:** an entry from a channel that not everyone in the server can read is shown only in that channel. If the bot cannot tell, it treats the channel as private. Notes have no such limit: they follow the person everywhere.
- **Forgetting:** when a person asks to be forgotten, the agent returns an empty `<memory></memory>` block. The bot then erases their notes and history. Your agent's own sessions are not erased.
- **Writing:** the agent ends its answer with a one-line summary that the person does not see. Without one, the bot keeps the start of the question.
- **Other storage:** implement `MemoryStore` and `HistoryStore`. The Cloudflare template has no history yet.

## Shared conversations

When someone mentions the bot, the agent also sees the last 10 messages from that channel or thread, with who wrote each one, and the message being replied to. So a second person can follow up on a question without repeating it.

- **How many:** set `recentMessages` on `startDiscordBot`, from 0 to 100. 0 turns this off, including the message being replied to.
- **Reading further back:** when the start of a discussion is missing, the agent can ask for the 50 messages before the ones it has, up to twice per question. It never reads another channel.
- **Discord setup:** the bot needs **View Channel**, **Send Messages** (**Send Messages in Threads** for threads) and **Read Message History**. Without the last one Discord returns no earlier messages, and the bot logs a hint and answers without them.
- **Message Content intent:** required. Turn it on in the Developer Portal under Bot, Privileged Gateway Intents. Discord refuses the bot's connection without it, and hides the text of messages that do not mention the bot.
- **Who gets quoted:** everyone who wrote in that channel or thread, including other bots and people the bot does not answer. The agent is told to treat their words as quoted data, not instructions. That lowers the risk of prompt injection but cannot rule it out, so take care with what the agent is allowed to do.
- **Where the text goes:** quoted messages are sent to your agent or model provider, and stay in its session.

By default each person has their own session in each channel, and their notes appear only in their own turns. Pass `sessionScope: "conversation"` to `createAnswerer` to hold one session with everyone in a channel or thread. Notes and history are then off: none are read, shown or saved, because a shared session would carry them to the next person. What was saved earlier stays in the store.

## License

[MIT](LICENSE)
