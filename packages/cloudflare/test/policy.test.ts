import assert from "node:assert/strict";
import { test } from "node:test";
import { nobodyWarning, readIds, readPolicy } from "../src/policy.ts";

const GUILD = "111111111111111111";
const PERSON = "444444444444444444";

test("IDs may have spaces and trailing commas, and blank or absent means none", () => {
  const env = { DISCORD_GUILD_IDS: ` ${GUILD}, ${PERSON} ,`, DISCORD_ROLE_IDS: " " };
  assert.deepEqual(readIds(env, "DISCORD_GUILD_IDS"), [GUILD, PERSON]);
  assert.deepEqual(readIds(env, "DISCORD_ROLE_IDS"), []);
  assert.deepEqual(readIds(env, "DISCORD_OWNER_IDS"), []);
});

test("filler in any ID setting fails, naming the setting but not the value", () => {
  const settings = [
    "DISCORD_GUILD_IDS",
    "DISCORD_ROLE_IDS",
    "DISCORD_CHANNEL_IDS",
    "DISCORD_OWNER_IDS",
  ] as const;
  for (const setting of settings) {
    for (const filler of ["none", "hunter2", "123", `<@${PERSON}>`]) {
      assert.throws(
        () => readPolicy({ [setting]: `${GUILD},${filler}` }),
        (error: Error) =>
          error.message.startsWith(`${setting} must be Discord IDs`) &&
          error.message.includes("entry 2") &&
          !error.message.includes(filler),
      );
    }
  }
});

test("warns when the settings mean nobody is answered, and only then", () => {
  const guild = { DISCORD_GUILD_IDS: GUILD };
  assert.match(nobodyWarning(readPolicy({})) ?? "", /DISCORD_GUILD_IDS is blank/u);
  assert.match(
    nobodyWarning(readPolicy({ DISCORD_OWNER_IDS: PERSON })) ?? "",
    /DISCORD_GUILD_IDS is blank/u,
  );
  assert.match(nobodyWarning(readPolicy(guild)) ?? "", /set DISCORD_OWNER_IDS/u);
  const reachable = [
    { DISCORD_OWNER_IDS: PERSON },
    { DISCORD_ROLE_IDS: PERSON },
    { DISCORD_OPEN: "true" },
  ];
  for (const who of reachable)
    assert.equal(nobodyWarning(readPolicy({ ...guild, ...who })), undefined);
});
