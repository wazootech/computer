/** The Worker entry point: the request and cron handlers, and the Durable Object class. */
import { worker } from "./worker.ts";

export { ComputerBot } from "./bot.ts";

export default worker satisfies ExportedHandler<Env>;
