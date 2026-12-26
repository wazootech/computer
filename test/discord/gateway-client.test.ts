import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { startGateway, type SocketConstructor } from "../../src/discord/gateway-client.ts";

class FakeSocket {
  static last: FakeSocket;
  onopen: ((event: unknown) => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onclose: ((event: { code: number; reason: string }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  sent: { op: number; d: Record<string, unknown> }[] = [];
  url: string;
  constructor(url: string) {
    this.url = url;
    FakeSocket.last = this;
  }
  send(data: string): void {
    this.sent.push(JSON.parse(data) as { op: number; d: Record<string, unknown> });
  }
  close(): void {}
  receive(frame: object): void {
    this.onmessage?.({ data: JSON.stringify(frame) });
  }
}

function start(extra: Partial<Parameters<typeof startGateway>[0]> = {}) {
  const events: string[] = [];
  const messages: unknown[] = [];
  const stop = startGateway({
    token: "secret-token",
    intents: 33281,
    url: "wss://gateway.test",
    log: (...parts) => events.push(parts.join(" ")),
    onReady: (ready) => events.push(`ready ${ready.userId} ${ready.guildIds.join(",")}`),
    onMessage: (message) => messages.push(message),
    socket: FakeSocket as unknown as SocketConstructor,
    ...extra,
  });
  return { socket: FakeSocket.last, events, messages, stop };
}

test("HELLO triggers a fresh IDENTIFY with the requested intents", () => {
  const { socket, stop } = start();
  socket.receive({ op: 10, d: { heartbeat_interval: 1_000_000 } });
  const identify = socket.sent.find((frame) => frame.op === 2);
  assert.equal(identify?.d.intents, 33281);
  assert.equal(identify?.d.token, "secret-token");
  stop();
});

test("READY reports the bot and its guilds; MESSAGE_CREATE reaches the caller", () => {
  const { socket, events, messages, stop } = start();
  socket.receive({ op: 10, d: { heartbeat_interval: 1_000_000 } });
  socket.receive({
    op: 0,
    s: 1,
    t: "READY",
    d: { session_id: "s1", user: { id: "900", username: "Data" }, guilds: [{ id: "g1" }] },
  });
  socket.receive({ op: 0, s: 2, t: "MESSAGE_CREATE", d: { id: "m1" } });
  assert.ok(events.includes("ready 900 g1"));
  assert.deepEqual(messages, [{ id: "m1" }]);
  stop();
});

test("a stopped client does not reconnect after a close", () => {
  const { socket, events, stop } = start();
  stop();
  socket.onclose?.({ code: 1006, reason: "" });
  assert.equal(
    events.some((line) => line.includes("reconnecting")),
    false,
  );
});

test("IDENTIFY uses the platform the host provides", () => {
  const { socket, stop } = start({ platform: "cloudflare" });
  socket.receive({ op: 10, d: { heartbeat_interval: 1_000_000 } });
  const identify = socket.sent.find((frame) => frame.op === 2);
  const properties = identify?.d.properties as { os?: string } | undefined;
  assert.equal(properties?.os, "cloudflare");
  stop();
});

test("never logs the token", () => {
  const { socket, events, stop } = start();
  socket.receive({ op: 10, d: { heartbeat_interval: 1_000_000 } });
  socket.receive({ op: 9, d: false });
  assert.equal(
    events.some((line) => line.includes("secret-token")),
    false,
  );
  stop();
});

test("reports a gap once a new session replaces a lost one, but not after a resume", () => {
  mock.timers.enable({ apis: ["setTimeout", "setInterval", "Date"], now: 1_000 });
  try {
    const gaps: number[] = [];
    const { stop } = start({ onGap: (since) => gaps.push(since) });
    const hello = () => FakeSocket.last.receive({ op: 10, d: { heartbeat_interval: 1_000_000 } });
    const ready = (id: string) =>
      FakeSocket.last.receive({
        op: 0,
        s: 1,
        t: "READY",
        d: { session_id: id, user: { id: "9" } },
      });
    const drop = () => {
      mock.timers.tick(5_000);
      FakeSocket.last.onclose?.({ code: 1006, reason: "" });
      mock.timers.tick(60_000);
      hello();
    };
    hello();
    drop();
    ready("s1");
    assert.deepEqual(gaps, [], "nothing was missed before the first session");
    drop();
    FakeSocket.last.receive({ op: 0, s: 2, t: "RESUMED", d: {} });
    assert.deepEqual(gaps, []);
    const lost = Date.now();
    drop();
    drop();
    FakeSocket.last.receive({ op: 9, d: false });
    drop();
    ready("s2");
    assert.deepEqual(gaps, [lost]);
    ready("s2");
    assert.equal(gaps.length, 1);
    stop();
  } finally {
    mock.timers.reset();
  }
});

test("a live session that Discord ends counts as a gap", () => {
  const gaps: number[] = [];
  const { socket, stop } = start({ onGap: (since) => gaps.push(since) });
  const ready = { op: 0, s: 1, t: "READY", d: { session_id: "s", user: { id: "9" } } };
  socket.receive({ op: 10, d: { heartbeat_interval: 1_000_000 } });
  socket.receive(ready);
  socket.receive({ op: 9, d: false });
  socket.receive(ready);
  assert.equal(gaps.length, 1);
  stop();
});
