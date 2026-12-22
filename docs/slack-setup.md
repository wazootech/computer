# Slack Transport Setup

This document outlines the steps to set up a Slack application for use with the `@wazootech/computer` Slack transport.

## 1. Create a Slack App

1.  Go to [api.slack.com/apps](https://api.slack.com/apps) and click "Create New App".
2.  Choose "From scratch".
3.  Give your app a name (e.g., "Computer Bot") and select your development Slack workspace.
4.  Click "Create App".

## 2. Configure Socket Mode

1.  In your app's settings, navigate to "Settings" -> "Socket Mode".
2.  Enable "Enable Socket Mode".
3.  A new "App-Level Token" will be generated. Copy this token (starts with `xapp-`) and store it securely. This is your `appToken`.

## 3. Add Scopes (Permissions)

1.  In your app's settings, navigate to "Features" -> "OAuth & Permissions".
2.  Scroll down to the "Bot Token Scopes" section.
3.  Add the following OAuth scopes:
    *   `app_mentions:read` (To receive mentions)
    *   `chat:write` (To send messages)
    *   `chat:write.customize` (To send messages with a customized name and icon)
    *   `channels:read` (To read channel information for policy)
    *   `groups:read` (To read private channel information for policy)
    *   `im:read` (To read direct message information for policy)
    *   `mpim:read` (To read multi-person direct message information for policy)
    *   `users:read` (To read user information for policy)
    *   `users:read.email` (To read user email addresses for policy, if needed)

## 4. Install the App to Your Workspace

1.  After adding the scopes, scroll up to "OAuth Tokens for Your Workspace" and click "Install to Workspace" (or "Reinstall to Workspace" if you've done this before).
2.  Authorize the app.
3.  Copy the "Bot User OAuth Token" (starts with `xoxb-`) and store it securely. This is your `botToken`.

## 5. Enable Event Subscriptions

1.  In your app's settings, navigate to "Features" -> "Event Subscriptions".
2.  Enable "Enable Events".
3.  Under "Subscribe to Bot Events", add:
    *   `app_mention` (When your bot is mentioned)
    *   `message.channels` (Messages in public channels)
    *   `message.groups` (Messages in private channels)
    *   `message.im` (Messages in direct messages)
    *   `message.mpim` (Messages in multi-person direct messages)

## 6. Your `computer` Configuration

To use the Slack transport, your `computer` bot's configuration will look something like this:

```typescript
import { startSlackBot } from "@wazootech/computer/slack";
import { make and configure your ask function, memory, etc. } from "./my-bot-logic";

const stopBot = startSlackBot({
  name: "my-slack-bot",
  appToken: process.env.SLACK_APP_TOKEN || "xapp-...", // Your App-Level Token
  botToken: process.env.SLACK_BOT_TOKEN || "xoxb-...", // Your Bot User OAuth Token
  policy: {
    teamIds: ["T0TEAMID1", "T0TEAMID2"], // Allowlisted Slack Team IDs
    channelIds: ["C0CHANNELID1"], // Optional: If empty, all channels in allowed teams are covered
    ownerIds: ["U0OWNERID1"], // Slack User IDs of owners
    open: false, // Set to true to allow any user in allowlisted teams/channels to interact
  },
  limits: {
    perPersonPerHour: 60,
    totalPerHour: 1000,
    gapMs: 500,
  },
  ask: myAskFunction,
  log: console.log,
});

// To stop the bot:
// stopBot();
```

Make sure to replace placeholder IDs (`T0TEAMID`, `C0CHANNELID`, `U0OWNERID`) with your actual Slack IDs.

## 7. Security Considerations

*   **Never expose your `appToken` or `botToken` publicly.** Use environment variables or a secure configuration management system.
*   The `computer` framework ensures that these tokens do not reach the agent adapter or the remote agent protocol (as per #14).
