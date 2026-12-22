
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
- **Transport**: how people reach the bot. Discord is in `src/discord/`. Slack is in [docs/slack-setup.md](docs/slack-setup.md). It admits a message and calls the answerer (`answer.ts`).

## License

[MIT](LICENSE)