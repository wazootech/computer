# Computer on Cloudflare

One-click deploy for a Computer-based Discord bot. This folder is the whole project: Wrangler treats it as the repository root when the button clones it.

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/wazootech/computer/tree/main/packages/cloudflare)

The setup page asks for `DISCORD_TOKEN` and `LLM_API_KEY`. Fill the non-secret `vars` in `wrangler.jsonc` before you deploy:

- `BOT_NAME`, `BOT_SYSTEM_PROMPT`: the bot's name and prompt.
- `DISCORD_GUILD_IDS`, `DISCORD_ROLE_IDS`, `DISCORD_CHANNEL_IDS`, `DISCORD_OWNER_IDS`: comma-separated allowlists. The policy is default-deny unless `DISCORD_OPEN` is `"true"`, which still requires an allowlisted guild.
- `DISCORD_RECENT_MESSAGES`: how many earlier messages from the same channel or thread the agent sees when it is mentioned, from 0 to 100, plus the message being replied to. The default is `"10"`; `"0"` turns both off.
- `SESSION_SCOPE`: `"person"` (default) gives each person their own session in each channel. `"conversation"` gives everyone in a channel or thread one shared session, and turns per-person notes off.
- `AGENT_KIND`: `llm` (default) for any OpenAI-compatible chat completions API, or `zo` for Wazoo Zo.
- `LLM_API_BASE`, `LLM_MODEL`: the chat completions endpoint and model.

In the Discord Developer Portal:

- **Bot, Privileged Gateway Intents:** turn on **Message Content Intent**. Discord refuses the connection without it.
- **Bot permissions:** when you invite the bot, give it **View Channels**, **Send Messages**, **Send Messages in Threads** and **Read Message History**. Without Read Message History the agent does not see earlier messages; the bot still answers, and logs a hint.

Earlier messages, including ones from people the bot does not answer, are sent to your model provider. More about [shared conversations](https://github.com/wazootech/computer#shared-conversations).

After deploy, the bot connects on its own: the Worker's cron wakes the Durable Object every minute and the object starts the Gateway socket once. You can also `POST /start` with `Authorization: Bearer <ADMIN_TOKEN>` if you set that optional secret. `GET /` is a health check.

The Durable Object holds the single Gateway socket and serializes turns. Notes and sessions live in its SQLite tables, keyed by the person and conversation the transport reports; the runtime decides when to use them.

For local work:

```sh
npm install
cp .dev.vars.example .dev.vars
bun test
npm run typecheck
npm run dev
```

The package depends on the published `@wazootech/computer` runtime. This template ships with the runtime's MIT license.
