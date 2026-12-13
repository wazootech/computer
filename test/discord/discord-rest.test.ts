import assert from "node:assert/strict";
import { test } from "node:test";
import { chunkReply, createRest } from "../../src/discord/discord-rest.ts";

test("chunkReply keeps short text whole and drops empty text", () => {
  assert.deepEqual(chunkReply("far out"), ["far out"]);
  assert.deepEqual(chunkReply("   "), []);
});

test("chunkReply splits long text on a boundary and caps the part count", () => {
  const words = "abide ".repeat(2000);
  const parts = chunkReply(words, 100);
  assert.ok(parts.length > 1 && parts.length <= 8);
  assert.ok(parts.every((part) => part.length <= 100));
});

test("reply threads the first part, never pings anyone, and reports the part count", async () => {
  const calls: { url: string; body: Record<string, unknown> }[] = [];
  const rest = createRest({
    token: "t",
    base: "https://discord.test/api",
    fetch: (async (url: string, init: { body: string }) => {
      calls.push({ url, body: JSON.parse(init.body) as Record<string, unknown> });
      return new Response(null, { status: 204 });
    }) as unknown as typeof fetch,
  });
  const text = `${"a".repeat(1500)}\n${"b".repeat(1500)}`;
  const count = await rest.reply({ id: "m1", channel_id: "c1", guild_id: "g1" }, text);
  assert.equal(count, 2);
  assert.equal(calls[0]?.url, "https://discord.test/api/channels/c1/messages");
  assert.deepEqual(calls[0]?.body.allowed_mentions, { parse: [] });
  assert.ok(calls[0]?.body.message_reference);
  assert.equal(calls[1]?.body.message_reference, undefined);
});

test("a failed post throws with the status", async () => {
  const rest = createRest({
    token: "t",
    fetch: (async () => new Response("nope", { status: 403 })) as unknown as typeof fetch,
  });
  await assert.rejects(rest.post("/channels/c1/messages", {}), /403/u);
});
