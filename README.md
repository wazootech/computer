# Computer

Computer is an open source, platform-agnostic runtime for team AI agents: a
shared assistant that lives in your chat, remembers what it learns, and can be
run by any team.

It is being built. The plan is in this repository's issues.

- **Owner:** [@EthanThatOneKid](https://github.com/EthanThatOneKid)
- **Setup, check, and test:** `pnpm install --frozen-lockfile && pnpm run format:check && pnpm run lint && pnpm run typecheck && pnpm test`

## How it fits together

A bot is three parts behind small interfaces in `src/`:

- **Agent** (`agent.ts`): whatever answers a message. Adapters wrap a hosted agent API or a model. Zo is in `src/zo/`.
- **Stores** (`memory.ts`, `file-stores.ts`): per-person notes and session ids. File-backed stores work with no setup.
- **Transport**: how people reach the bot. Discord is in `src/discord/`. It admits a message and calls the answerer (`answer.ts`).

## License

[MIT](LICENSE)
