/** The Worker entry point. The cron keeps the Durable Object's Gateway connection alive. */
import { ComputerBot } from "./bot.ts";
import type { WorkerEnv } from "./env.ts";

export { ComputerBot };

async function ensureBot(env: WorkerEnv): Promise<void> {
  await env.BOT.getByName("computer").ensureStarted();
}

const worker: ExportedHandler<WorkerEnv> = {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === "/" && request.method === "GET") return Response.json({ ok: true });
    if (pathname === "/start" && request.method === "POST") {
      const adminToken = env.ADMIN_TOKEN;
      if (adminToken !== undefined && adminToken !== "") {
        if (request.headers.get("authorization") !== `Bearer ${adminToken}`) {
          return new Response("Unauthorized", { status: 401 });
        }
      }
      await ensureBot(env);
      return Response.json({ started: true });
    }
    return new Response("Not found", { status: 404 });
  },
  async scheduled(_controller: ScheduledController, env: WorkerEnv): Promise<void> {
    await ensureBot(env);
  },
};

export default worker;
