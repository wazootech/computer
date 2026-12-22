/** The Worker's two ways in: HTTP requests, and the cron that keeps the bot connected. */
import type { WorkerEnv } from "./env.ts";

async function ensureBot(env: WorkerEnv): Promise<void> {
  await env.BOT.getByName("computer").ensureStarted();
}

/** startRefusal returns why POST /start is refused, or undefined when the caller may start the bot. */
function startRefusal(request: Request, adminToken = ""): Response | undefined {
  if (adminToken === "")
    return new Response(
      "Set the ADMIN_TOKEN secret to use /start. The bot also starts on its own.",
      { status: 403 },
    );
  if (request.headers.get("authorization") === `Bearer ${adminToken}`) return undefined;
  return new Response("Unauthorized", { status: 401 });
}

/** worker answers the health check and /start, and starts the bot on every cron tick. */
export const worker = {
  async fetch(request: Request, env: WorkerEnv): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === "/" && request.method === "GET") return Response.json({ ok: true });
    if (pathname === "/start" && request.method === "POST") {
      const refusal = startRefusal(request, env.ADMIN_TOKEN);
      if (refusal !== undefined) return refusal;
      await ensureBot(env);
      return Response.json({ started: true });
    }
    return new Response("Not found", { status: 404 });
  },
  async scheduled(_controller: ScheduledController, env: WorkerEnv): Promise<void> {
    await ensureBot(env);
  },
};
