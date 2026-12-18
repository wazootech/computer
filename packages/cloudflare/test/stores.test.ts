import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_NOTES_CHARS } from "@wazootech/computer";
import { createDurableStores } from "../src/stores.ts";

function fakeState(): DurableObjectState {
  const rows = new Map<string, string>();
  const sql = {
    exec(query: string, ...args: string[]) {
      if (query.startsWith("CREATE TABLE")) return { one: () => null };
      if (query.startsWith("SELECT notes"))
        return {
          one: () => (rows.has(`n:${args[0]}`) ? { notes: rows.get(`n:${args[0]}`) } : null),
        };
      if (query.startsWith("SELECT session_id"))
        return {
          one: () => (rows.has(`s:${args[0]}`) ? { session_id: rows.get(`s:${args[0]}`) } : null),
        };
      if (query.startsWith("INSERT INTO notes")) rows.set(`n:${args[0]}`, args[1] ?? "");
      if (query.startsWith("INSERT INTO sessions")) rows.set(`s:${args[0]}`, args[1] ?? "");
      return { one: () => null };
    },
  };
  return { storage: { sql } } as unknown as DurableObjectState;
}

test("notes are saved and loaded for one person only", async () => {
  const stores = createDurableStores(fakeState());
  await stores.memory.save("123", " prefers short replies ");
  assert.equal(await stores.memory.load("123"), "prefers short replies");
  assert.equal(await stores.memory.load("456"), "");
});

test("notes are capped at the runtime limit", async () => {
  const stores = createDurableStores(fakeState());
  await stores.memory.save("123", "x".repeat(MAX_NOTES_CHARS + 100));
  assert.equal((await stores.memory.load("123")).length, MAX_NOTES_CHARS);
});

test("sessions accept the runtime's colon-separated keys", () => {
  const stores = createDurableStores(fakeState());
  const key = "agent:llm:discord:channel:123";
  assert.equal(stores.sessions.get(key), undefined);
  stores.sessions.set(key, "zo-session:abc");
  assert.equal(stores.sessions.get(key), "zo-session:abc");
});
