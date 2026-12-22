/** The deploy button's setup page asks for every name in these files and accepts no blank. */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const read = (file: string) => readFileSync(join(import.meta.dirname, "..", file), "utf8");
const FORM = [
  "DISCORD_GUILD_IDS",
  "DISCORD_OWNER_IDS",
  "DISCORD_TOKEN",
  "LLM_API_BASE",
  "LLM_API_KEY",
  "LLM_MODEL",
];

test("the setup page asks only for what every new bot needs, and explains each field", () => {
  const secrets = [...read(".dev.vars.example").matchAll(/^(\w+)=/gmu)].map((match) => match[1]);
  const block = /"vars": \{([^}]*)\}/u.exec(read("wrangler.jsonc"))?.[1] ?? "";
  const vars = [...block.matchAll(/^\s*"(\w+)":/gmu)].map((match) => match[1]);
  assert.deepEqual([...secrets, ...vars].toSorted(), FORM);
  const described = JSON.parse(read("package.json")) as { cloudflare: { bindings: object } };
  assert.deepEqual(Object.keys(described.cloudflare.bindings).toSorted(), FORM);
});
