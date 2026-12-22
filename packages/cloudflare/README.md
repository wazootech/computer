# Computer on Cloudflare

Deploy your own Computer-based Discord bot to your Cloudflare account. You need a Discord server you manage, a GitHub or GitLab account, and an API key from OpenAI or any OpenAI-compatible model provider.

## Set up a bot

1. **Create the Discord application.** In the [Discord Developer Portal](https://discord.com/developers/applications), choose **New Application** and name it. Copy the **Application ID** from **General Information**.
1. **Get the bot token.** Open **Bot**, choose **Reset Token**, and copy the token. Discord shows it once. Treat it like a password.
1. **Turn on Message Content Intent.** It is on the same **Bot** page, under **Privileged Gateway Intents**. Save. Discord refuses the bot's connection without it.
1. **Invite the bot to your server.** Put your Application ID in this link, open it, and pick the server:

   ```
   https://discord.com/oauth2/authorize?client_id=YOUR_APPLICATION_ID&scope=bot&permissions=274877975552
   ```

   The link gives the bot **View Channels**, **Send Messages**, **Send Messages in Threads** and **Read Message History**. In a private channel, also add the bot to the channel.

1. **Find your IDs.** In Discord, open **User Settings**, **Advanced**, and turn on **Developer Mode**. Right-click the server and choose **Copy Server ID**. Right-click yourself, and anyone else who may use the bot, and choose **Copy User ID**.
1. **Press the button** and fill in the form:

   [![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/wazootech/computer/tree/main/packages/cloudflare)

   | Field | What to enter |
   | --- | --- |
   | `DISCORD_TOKEN` | The bot token. |
   | `LLM_API_KEY` | Your model provider's API key. |
   | `DISCORD_GUILD_IDS` | Your server ID. For several servers, separate the IDs with commas. |
   | `DISCORD_OWNER_IDS` | The user IDs of the people who may use the bot, separated by commas. The bot ignores everyone else. |
   | `LLM_API_BASE` | Keep `https://api.openai.com`, or enter your provider's address without `/v1`. |
   | `LLM_MODEL` | Keep the default, or enter a model name from your provider. |

1. **Check the form before you deploy.**
   - Your browser may have filled in a saved email or password. Look at every field and replace anything you did not enter. Every field except `DISCORD_TOKEN` and `LLM_API_KEY` is saved in the new repository, so a password there would be saved too.
   - Tick the box that makes the new repository private. It is off by default, and the repository holds your server and user IDs.
1. **Deploy, then wait.** Cloudflare can take up to about 15 minutes to run the bot for the first time. You do not need to do anything.
1. **Mention the bot** in your server: `@YourBot hello`.

## Use it together

When someone mentions the bot, it sees the last 10 messages in that channel or thread and who wrote each one. So one person can ask, and another can follow up without repeating the question.

At first, only the people in `DISCORD_OWNER_IDS` get answers. To let more people in, [change one of these settings](#change-settings-later):

- **A few people:** add their user IDs to `DISCORD_OWNER_IDS`.
- **A team:** set `DISCORD_ROLE_IDS` to a role they share.
- **The whole server:** set `DISCORD_OPEN` to `"true"`. You pay for everyone's questions.

## Choose a model

The default, `gpt-6-luna`, is OpenAI's low-cost model. For harder questions, try `gpt-6.2-sol`, which costs about 20 times as much.

To use models from many companies with one key, use [OpenRouter](https://openrouter.ai):

1. Create a key in your [OpenRouter settings](https://openrouter.ai/settings/keys) and enter it as `LLM_API_KEY`.
1. Set `LLM_API_BASE` to `https://openrouter.ai/api`.
1. Open the [low-cost models people use most this week](https://openrouter.ai/models?max_price=1&order=top-weekly).
1. Open a model and check both its input and **output** price, because some have cheap input and expensive output. Prices differ between the companies that host it.
1. Copy the full model ID, such as `deepseek/deepseek-v4.1-flash-1214`, into `LLM_MODEL`.
1. Ask your bot a few real questions before you decide. Popular does not mean best for your use.

Low-cost models to try first, as of December 2026:

| Model ID | Open weight |
| --- | --- |
| `deepseek/deepseek-v4.1-flash-1214` | Yes |
| `z-ai/glm-5.3-flash` | Yes |
| `tencent/hy4-flash` | Yes |
| `openai/gpt-6-luna` | No |
| `anthropic/claude-haiku-5.5` | No |

Before you use OpenRouter:

- **Privacy:** it sends your messages to other companies that run the models. Turn off training in its [privacy settings](https://openrouter.ai/settings/privacy).
- **Fee:** it adds [5.5%, at least $0.80](https://openrouter.ai/docs/faq), when you buy credits by card.
- **Free models:** IDs that end in `:free` allow only 50 requests a day until you have bought $10 of credits.

Google's own Gemini address does not work here yet. Use Gemini through OpenRouter.

## Privacy

When someone mentions the bot, earlier messages from that channel or thread, including ones from people the bot does not answer, are sent to your model provider. More about [shared conversations](https://github.com/wazootech/computer#shared-conversations).

## Change settings later

- **Settings that are not secret:** Cloudflare created a repository for your bot. Edit `vars` in its `wrangler.jsonc`, which holds what you entered in the form, and push. Cloudflare deploys the change.
- **Secrets:** in the Cloudflare dashboard, open your Worker, then **Settings**, **Variables and Secrets**. Never put a secret in the repository.

All of these are optional:

| Setting | What it does |
| --- | --- |
| `BOT_NAME` | The bot's name in logs, `computer` by default. Changing it starts new sessions. |
| `BOT_SYSTEM_PROMPT` | Instructions for the agent. The default is a concise, helpful team assistant. |
| `DISCORD_ROLE_IDS` | Role IDs. Anyone with one of these roles may use the bot, as well as the people in `DISCORD_OWNER_IDS`. |
| `DISCORD_CHANNEL_IDS` | Channel IDs. The bot answers only in these channels. Without it, the bot answers in every channel it can see. A thread has its own ID. |
| `DISCORD_OPEN` | `"true"` lets everyone in your server use the bot. You pay for their questions. |
| `DISCORD_RECENT_MESSAGES` | How many earlier messages from the same channel or thread the agent sees, from 0 to 100, plus the message being replied to. The default is `"10"`; `"0"` turns both off. |
| `SESSION_SCOPE` | `"person"` (default) gives each person their own session in each channel. `"conversation"` gives everyone in a channel or thread one shared session, and turns per-person notes off. |
| `AGENT_KIND` | `"llm"` (default) for an OpenAI-compatible API, or `"zo"` for Wazoo Zo. |
| `ZO_AGENT_ID` | The Zo agent, needed with `"zo"`. Also add the secrets `ZO_WORKSPACE_ID`, `ZO_SYSTEM_API_CLIENT_ID` and `ZO_SYSTEM_API_CLIENT_SECRET`. |
| `ADMIN_TOKEN` | A secret: a long random value that turns on `POST /start`. |

With `ADMIN_TOKEN` set, you can start the bot without waiting. Without it, `/start` refuses every request.

```sh
curl -X POST -H "Authorization: Bearer $ADMIN_TOKEN" https://YOUR_WORKER.workers.dev/start
```

## If the bot does not answer

Open your Worker in the Cloudflare dashboard and look at its logs.

- **No logs at all:** the first run has not happened yet. Wait up to about 15 minutes after the first deploy.
- **An error that names a setting:** fix that setting. For example, ID settings accept only Discord IDs, not words such as `none`.
- **"the bot will not answer anyone":** the server ID is missing, or no one is allowed to use the bot.
- **"disallowed intents":** turn on Message Content Intent. The bot tries again within 5 minutes.
- **"authentication failed":** the Discord token is wrong or was reset. Enter the new one as `DISCORD_TOKEN`.
- **"READY reports no guilds":** the bot is not in any server. Use the invite link above.
- **"failed to answer":** the bot saw the message, but the model provider or Discord returned an error. The log line says which. Check the API key, address, model name and your provider balance.
- **No line about your message:** check that you mentioned the bot itself and not a role with the same name, that your user ID is in `DISCORD_OWNER_IDS`, that the server ID is right, and that the bot can see the channel.

## How it works

Every minute, a cron trigger makes sure the bot's Durable Object is running. The object holds the single Discord connection and takes turns in order. Notes and sessions live in its SQLite tables, keyed by the person and conversation Discord reports. `GET /` is a health check and does not start the bot.

## Local work

```sh
npm install
cp .dev.vars.example .dev.vars # then fill it in
npm run typecheck
bun test
npm run dev
```

`npm run typecheck` first generates the Worker's types with `wrangler types`. The package depends on the published `@wazootech/computer` runtime. This template ships with the runtime's MIT license.
