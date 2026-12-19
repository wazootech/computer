# Computer on Cloudflare

One-click deploy for a Computer-based Discord bot. This folder is the whole project: Wrangler treats it as the repository root when the button clones it.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/wazootech/computer/tree/main/packages/cloudflare)

The setup page asks for `DISCORD_TOKEN` and `LLM_API_KEY`. Fill the non-secret `vars` in `wrangler.jsonc` before you deploy:

- `BOT_NAME`, `BOT_SYSTEM_PROMPT`: the bot's name and prompt.
- `DISCORD_GUILD_IDS`, `DISCORD_ROLE_IDS`, `DISCORD_CHANNEL_IDS`, `DISCORD_OWNER_IDS`: comma-separated allowlists. The policy is default-deny unless `DISCORD_OPEN` is `"true"`, which still requires an allowlisted guild.
- `AGENT_KIND`: `llm` (default) for any OpenAI-compatible chat completions API, or `zo` for Wazoo Zo.
- `LLM_API_BASE`, `LLM_MODEL`: the chat completions endpoint and model.

After deploy, the bot connects on its own: the Worker's cron wakes the Durable Object every minute and the object starts the Gateway socket once. You can also `POST /start` with `Authorization: Bearer <ADMIN_TOKEN>` if you set that optional secret. `GET /` is a health check.

The Durable Object holds the single Gateway socket and serializes turns. Notes and sessions live in its SQLite tables, keyed by the person and conversation the transport reports; the runtime's notes memory and session handling are unchanged.

For local work:

```sh
npm install
cp .dev.vars.example .dev.vars
bun test
npm run typecheck
npm run dev
```

The package depends on the published `@wazootech/computer` runtime. This template ships with the runtime's MIT license.
