/** The whole bot against a fake Discord: a dropped connection, a thread, and its own wording. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { startDiscordBot } from "../../src/discord/index.ts";

const idAt = (ms: number) => String(BigInt(ms - 1_420_070_400_000) << 22n);
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

class FakeSocket {
  static all: FakeSocket[] = [];
  onmessage?: (event: { data: string }) => void;
  onclose?: (event: { code: number; reason: string }) => void;
  constructor() {
    FakeSocket.all.push(this);
  }
  send(): void {}
  close(code: number, reason: string): void {
    this.onclose?.({ code, reason });
  }
  receive(op: number, d: unknown, t?: string): void {
    this.onmessage?.({ data: JSON.stringify({ op, d, t, s: 1 }) });
  }
}

test("answers a mention sent while it was disconnected, once", async () => {
  const real = { socket: globalThis.WebSocket, fetch: globalThis.fetch };
  const replies: string[] = [];
  let quoted: string | undefined;
  const missed = {
    id: idAt(Date.now() + 1000),
    channel_id: "thread",
    content: "<@900> still there?",
    author: { id: "42" },
  };
  const bodies: Record<string, unknown> = {
    "/guilds/g1/channels": [],
    "/guilds/g1/threads/active": { threads: [{ id: "thread", last_message_id: missed.id }] },
    "/guilds/g1/members/42": { roles: ["staff"] },
    [`/channels/thread/messages?before=${missed.id}&limit=10`]: [
      { id: "2", content: "jotted that down", author: { id: "900", bot: true } },
      { id: "1", content: "hello", author: { id: "42" } },
    ],
    "/channels/thread": { type: 11, parent_id: "c1" },
  };
  globalThis.WebSocket = FakeSocket as unknown as typeof WebSocket;
  globalThis.fetch = (async (url: string, init: { method: string; body?: string }) => {
    const path = url.replace("https://discord.test", "");
    if (init.method === "POST") {
      if (init.body !== undefined)
        replies.push((JSON.parse(init.body) as { content: string }).content);
      return new Response(null, { status: 204 });
    }
    return Response.json(path.includes("/messages?after=") ? [missed] : (bodies[path] ?? []));
  }) as unknown as typeof fetch;
  const stop = startDiscordBot({
    name: "test",
    token: "t",
    apiBase: "https://discord.test",
    policy: {
      guildIds: ["g1"],
      roleIds: ["staff"],
      channelIds: ["c1"],
      ownerIds: [],
      open: false,
    },
    limits: { gapMs: 0, perPersonPerHour: 9, totalPerHour: 9 },
    wording: { emptyAnswer: "zoned out", notesNotice: "jotted that down" },
    ask: async (q) => ((quoted = q.recent?.messages.map(({ text }) => text).join()), ""),
    log: () => undefined,
  });
  const ready = { session_id: "s", user: { id: "900" }, guilds: [{ id: "g1" }] };
  try {
    const first = FakeSocket.all.at(-1);
    first?.receive(10, { heartbeat_interval: 1_000_000 });
    first?.receive(0, ready, "READY");
    first?.close(4000, "dropped");
    while (FakeSocket.all.at(-1) === first) await wait(50);
    const next = FakeSocket.all.at(-1);
    next?.receive(10, { heartbeat_interval: 1_000_000 });
    next?.receive(0, ready, "READY");
    await wait(100);
    assert.deepEqual(replies, ["zoned out"], "answered from catch-up alone");
    next?.receive(0, { ...missed, guild_id: "g1", member: { roles: ["staff"] } }, "MESSAGE_CREATE");
    await wait(50);
    assert.deepEqual(replies, ["zoned out"], "not answered again when it also arrives live");
    assert.equal(quoted, "hello", "its own notes notice is not quoted back");
  } finally {
    stop();
    globalThis.WebSocket = real.socket;
    globalThis.fetch = real.fetch;
  }
});
