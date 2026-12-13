import assert from "node:assert/strict";
import { test } from "node:test";

import { createKeyedQueue } from "../src/keyed-queue.ts";

const tick = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

test("runs one key's tasks serially in arrival order", async () => {
  const queue = createKeyedQueue();
  const events: string[] = [];
  const a = queue.run("k", async () => {
    events.push("a:start");
    await tick(20);
    events.push("a:end");
  });
  const b = queue.run("k", async () => {
    events.push("b:start");
    events.push("b:end");
  });
  await Promise.all([a, b]);
  assert.deepEqual(events, ["a:start", "a:end", "b:start", "b:end"]);
});

test("different keys run concurrently", async () => {
  const queue = createKeyedQueue();
  const events: string[] = [];
  const a = queue.run("x", async () => {
    events.push("x:start");
    await tick(20);
    events.push("x:end");
  });
  const b = queue.run("y", async () => {
    events.push("y:start");
    events.push("y:end");
  });
  await Promise.all([a, b]);
  assert.deepEqual(events, ["x:start", "y:start", "y:end", "x:end"]);
});

test("a rejection does not block the next task and still rejects its caller", async () => {
  const queue = createKeyedQueue();
  const first = queue.run("k", () => Promise.reject(new Error("boom")));
  const second = queue.run("k", () => Promise.resolve("ok"));
  await assert.rejects(first, /boom/u);
  assert.equal(await second, "ok");
});

test("cleans up idle keys", async () => {
  const queue = createKeyedQueue();
  await queue.run("k", () => Promise.resolve(1));
  await tick(0);
  assert.equal(queue.size, 0);
  const slow = queue.run("k", () => tick(10));
  assert.equal(queue.size, 1);
  await slow;
  await tick(0);
  assert.equal(queue.size, 0);
});
