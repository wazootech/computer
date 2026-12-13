import assert from "node:assert/strict";
import { test } from "node:test";
import { planClose } from "../../src/discord/gateway-close.ts";

test("disallowed intents wait five minutes and say how to fix it", () => {
  const plan = planClose(4014, 1);
  assert.equal(plan.delayMs, 300_000);
  assert.match(plan.hint ?? "", /Message Content Intent/u);
});

test("a rejected token waits and names the variable", () => {
  assert.match(planClose(4004, 1).hint ?? "", /bot token/u);
});

test("an invalid session drops the session; an ordinary close keeps it", () => {
  assert.equal(planClose(4009, 1).dropSession, true);
  assert.equal(planClose(4010, 1).delayMs, 1_000);
  assert.equal(planClose(1006, 1).dropSession, false);
});

test("backoff doubles with attempts, is jittered, and is capped", () => {
  assert.equal(planClose(1006, 1, () => 0).delayMs, 500);
  assert.equal(planClose(1006, 3, () => 1).delayMs, 4_000);
  assert.ok(planClose(1006, 40, () => 1).delayMs <= 300_000);
});
