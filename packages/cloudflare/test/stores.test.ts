import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_NOTES_CHARS } from "@wazootech/computer";
import { createDurableStores } from "../src/stores.ts";

function fakeState(): DurableObjectState {
  const rows = new Map<string, string>();
  // Like the real cursor: toArray() is empty when nothing matches, and one() throws.
  const cursor = (found: Record<string, string>[]) => ({
    toArray: () => found,
    one: () => {
      if (found.length !== 1) throw new Error("Expected exactly one result from SQL query");
      return found[0];
    },
  });
  const select = (key: string, column: string) => {
    const value = rows.get(key);
    return cursor(value === undefined ? [] : [{ [column]: value }]);
  };
  const sql = {
    exec(query: string, ...args: string[]) {
      if (query.startsWith("SELECT notes")) return select(`n:${args[0]}`, "notes");
      if (query.startsWith("SELECT session_id")) return select(`s:${args[0]}`, "session_id");
      if (query.startsWith("INSERT INTO notes")) rows.set(`n:${args[0]}`, args[1] ?? "");
      if (query.startsWith("INSERT INTO sessions")) rows.set(`s:${args[0]}`, args[1] ?? "");
      return cursor([]);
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
