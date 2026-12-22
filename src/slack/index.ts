
/** The Slack transport for Computer's runtime. */
export { createSlackConnection, type SlackConnectionOptions } from "./connection.ts";
export { admit, type IncomingSlackEvent, type Policy } from "./policy.ts";
export { createMessageHandler, type HandlerDeps } from "./handler.ts";
export { renderText } from "./components.ts";
export { startSlackBot, type SlackBotOptions } from "./bot.ts";
