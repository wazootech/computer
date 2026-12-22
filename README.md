# Computer

Computer is an open source, platform-agnostic runtime for team AI agents: a
shared assistant that lives in your chat, remembers what it learns, and can be
run by any team.

The runtime is published on npm as `@wazootech/computer`. The remaining plan is in this repository's issues.

- **Owner:** [@EthanThatOneKid](https://github.com/EthanThatOneKid)
- **Setup, check, and test:** `pnpm install --frozen-lockfile && pnpm run format:check && pnpm run lint && pnpm run typecheck && pnpm test`

## Run one

The [Cloudflare template](packages/cloudflare/README.md) deploys a Discord bot in one click. It uses a Durable Object for the Gateway socket, notes and sessions, and picks between any OpenAI-compatible chat API (`@wazootech/computer/http`) and Wazoo Zo (`@wazootech/computer/zo`). Its policy is default-deny until you allowlist guilds, roles, channels or owners.

## How it fits together

A bot is three parts behind small interfaces in `src/`:

- **Agent** (`agent.ts`): whatever answers a message. Adapters wrap a hosted agent API or a model. Zo is in `src/zo/`.
- **Stores** (`memory.ts`, `file-stores.ts`): per-person notes and session ids. File-backed stores work with no setup.
- **Transport**: how people reach the bot. Discord is in `src/discord/`. It admits a message and calls the answerer (`answer.ts`).

## Shared conversations

When someone mentions the bot, the agent also sees the last 10 messages from that channel or thread, with who wrote each one, and the message being replied to. So a second person can follow up on a question without repeating it.

- **How many:** set `recentMessages` on `startDiscordBot`, from 0 to 100. 0 turns this off, including the message being replied to.
- **Discord setup:** the bot needs **View Channel**, **Send Messages** (**Send Messages in Threads** for threads) and **Read Message History**. Without the last one Discord returns no earlier messages, and the bot logs a hint and answers without them.
- **Message Content intent:** required. Turn it on in the Developer Portal under Bot, Privileged Gateway Intents. Discord refuses the bot's connection without it, and hides the text of messages that do not mention the bot.
- **Who gets quoted:** everyone who wrote in that channel or thread, including other bots and people the bot does not answer. The agent is told to treat their words as quoted data, not instructions. That lowers the risk of prompt injection but cannot rule it out, so take care with what the agent is allowed to do.
- **Where the text goes:** quoted messages are sent to your agent or model provider, and stay in its session.

By default each person has their own session in each channel, and their notes appear only in their own turns. Pass `sessionScope: "conversation"` to `createAnswerer` to hold one session with everyone in a channel or thread. Notes are then off: none are read, shown or saved, because a shared session would carry them to the next person. Notes saved earlier stay in the store.

## License

[MIT](LICENSE)
