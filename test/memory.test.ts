import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import type { Agent } from "../src/agent.ts";
import { createFileMemoryStore, createFileSessionStore, isSafeId } from "../src/file-stores.ts";
import { extractNotes, shouldAnnounceNotes, splitMemory } from "../src/memory.ts";

const agentSaying = (reply: string): Agent => ({
  id: "a",
  ask: async () => ({ reply, sessionId: "s" }),
});

test("splitMemory takes the last block out and keeps the rest", () => {
  assert.deepEqual(splitMemory("hi < memory >one</memory> there <memory> two </memory>"), {
    visible: "hi  there",
    notes: "two",
  });
  assert.deepEqual(splitMemory("no notes"), { visible: "no notes", notes: undefined });
});

test("extractNotes returns new notes and ignores UNCHANGED or identical ones", async () => {
  const exchange = { notes: "old", question: "q", reply: "r" };
  assert.equal(await extractNotes(agentSaying("<memory>new</memory>"), exchange), "new");
  assert.equal(await extractNotes(agentSaying("<memory>UNCHANGED</memory>"), exchange), undefined);
  assert.equal(await extractNotes(agentSaying("<memory>old</memory>"), exchange), undefined);
  assert.equal(await extractNotes(agentSaying("no block"), exchange), undefined);
});

test("shouldAnnounceNotes only on the first notes", () => {
  assert.equal(shouldAnnounceNotes("", "x"), true);
  assert.equal(shouldAnnounceNotes("a", "b"), false);
  assert.equal(shouldAnnounceNotes("", " "), false);
});

test("the file memory store round-trips notes and refuses unsafe ids", async () => {
  const dir = mkdtempSync(join(tmpdir(), "computer-memory-"));
  const store = createFileMemoryStore(dir);
  assert.equal(await store.load("123"), "");
  await store.save("123", "  likes tea  ");
  assert.equal(await store.load("123"), "likes tea\n");
  await assert.rejects(store.save("../escape", "x"), /unsafe/u);
  assert.equal(isSafeId("a/b"), false);
  assert.equal(isSafeId("U123_abc-9"), true);
});

test("the file memory store rejects when notes exist but cannot be read", async () => {
  const dir = mkdtempSync(join(tmpdir(), "computer-memory-"));
  mkdirSync(join(dir, "123.md")); // a folder in the file's place fails to read on every system
  await assert.rejects(createFileMemoryStore(dir).load("123"));
});

test("the file session store persists ids across instances", () => {
  const file = join(mkdtempSync(join(tmpdir(), "computer-sessions-")), "sub", "s.json");
  createFileSessionStore(file, () => undefined).set("k", "s1");
  assert.equal(createFileSessionStore(file, () => undefined).get("k"), "s1");
  assert.match(readFileSync(file, "utf8"), /"session_id": "s1"/u);
});
