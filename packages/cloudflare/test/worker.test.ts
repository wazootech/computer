import assert from "node:assert/strict";
import { test } from "node:test";
import type { WorkerEnv } from "../src/env.ts";
import { worker } from "../src/worker.ts";

function setup(adminToken?: string) {
  const started: string[] = [];
  const env = {
    BOT: { getByName: (name: string) => ({ ensureStarted: async () => void started.push(name) }) },
    ADMIN_TOKEN: adminToken,
  } as unknown as WorkerEnv;
  const start = async (authorization?: string): Promise<number> => {
    const headers = authorization === undefined ? undefined : { authorization };
    const request = new Request("https://bot.test/start", { method: "POST", headers });
    return (await worker.fetch(request, env)).status;
  };
  return { env, start, started };
}

test("/start is refused when no token is configured, whatever the caller sends", async () => {
  for (const token of [undefined, ""]) {
    const { start, started } = setup(token);
    for (const header of [undefined, "Bearer ", "Bearer undefined", "Bearer x"])
      assert.equal(await start(header), 403);
    assert.deepEqual(started, []);
  }
});

test("/start needs the exact token when one is configured", async () => {
  const { start, started } = setup("s3cret");
  assert.equal(await start(), 401);
  assert.equal(await start("Bearer wrong"), 401);
  assert.deepEqual(started, []);
  assert.equal(await start("Bearer s3cret"), 200);
  assert.deepEqual(started, ["computer"]);
});

test("the cron starts the bot without any token", async () => {
  const { env, started } = setup();
  await worker.scheduled({} as ScheduledController, env);
  assert.deepEqual(started, ["computer"]);
});

test("the health check does not start the bot", async () => {
  const { env, started } = setup();
  assert.equal((await worker.fetch(new Request("https://bot.test/"), env)).status, 200);
  assert.deepEqual(started, []);
});
