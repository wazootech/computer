import assert from "node:assert/strict";
import { test } from "node:test";

import { createRateLimiter, limitMessage } from "../src/rate-limit.ts";

const limits = { gapMs: 10_000, perPersonPerHour: 3, totalPerHour: 5 };

test("enforces the gap between one person's questions, and tells them once", () => {
  const limiter = createRateLimiter(limits);
  assert.deepEqual(limiter.take("a", 0), { ok: true });
  assert.deepEqual(limiter.take("a", 3_000), { ok: false, reason: "gap", notify: true });
  assert.deepEqual(limiter.take("a", 4_000), { ok: false, reason: "gap", notify: false });
  assert.deepEqual(limiter.take("a", 11_000), { ok: true });
});

test("caps one person per hour without affecting others", () => {
  const limiter = createRateLimiter(limits);
  for (const t of [0, 11_000, 22_000]) assert.equal(limiter.take("a", t).ok, true);
  assert.deepEqual(limiter.take("a", 33_000), { ok: false, reason: "person", notify: true });
  assert.equal(limiter.take("b", 34_000).ok, true);
});

test("caps everyone together, and the window slides", () => {
  const limiter = createRateLimiter(limits);
  for (const [i, id] of ["a", "b", "c", "d", "e"].entries())
    assert.equal(limiter.take(id, i * 1000).ok, true);
  assert.deepEqual(limiter.take("f", 6_000), { ok: false, reason: "total", notify: true });
  assert.equal(limiter.take("f", 3_700_000).ok, true);
});

test("every refusal has a message", () => {
  for (const reason of ["gap", "person", "total"] as const)
    assert.ok(limitMessage(reason).length > 10);
});
