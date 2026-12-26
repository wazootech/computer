import assert from "node:assert/strict";
import { test } from "node:test";
import { createParentReader } from "../../src/discord/threads.ts";

const at = (channel_id: string) => ({ id: "m", channel_id });

test("a thread has a parent channel, read once; a channel's category does not count", async () => {
  const paths: string[] = [];
  const read = createParentReader({
    get: async (path) => (
      paths.push(path),
      { type: path.endsWith("thread") ? 11 : 0, parent_id: "above" }
    ),
    log: () => assert.fail("nothing to log"),
  });
  assert.equal(await read(at("thread")), "above");
  assert.equal(await read(at("thread")), "above");
  assert.equal(await read(at("channel")), undefined);
  assert.deepEqual(paths, ["/channels/thread", "/channels/channel"]);
});

test("a failed read is logged, gives no parent, and is tried again", async () => {
  let reads = 0;
  const lines: unknown[] = [];
  const read = createParentReader({
    get: async () => (reads++, Promise.reject(new Error("503"))),
    log: (line) => lines.push(line),
  });
  assert.equal(await read(at("t")), undefined);
  await read(at("t"));
  assert.equal(reads, 2);
  assert.match(String(lines[0]), /which channel t belongs to.*503/u);
});
