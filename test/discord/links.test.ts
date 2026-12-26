import assert from "node:assert/strict";
import { test } from "node:test";

import { createRest } from "../../src/discord/discord-rest.ts";
import { createLinkFilter } from "../../src/discord/links.ts";

const filter = createLinkFilter(["https://github.com/my-org/", "https://discord.com/channels/1/"]);

test("keeps trusted links as they are", () => {
  for (const link of [
    "https://github.com/my-org/app/issues/9#issuecomment-1",
    "[the diff](https://github.com/my-org/app/compare/main...next)",
    "<https://github.com/my-org/.github/blob/main/README.md>",
    "https://discord.com/channels/1/5/9",
  ])
    assert.equal(filter(link), link);
});

test("turns every other web link into plain text", () => {
  assert.equal(filter("see https://example.com/a?b=c, ok"), "see example.com/a?b=c, ok");
  assert.equal(filter("[docs](HTTP://example.com/x)"), "[docs](example.com/x)");
  assert.equal(createLinkFilter([])("https://github.com/my-org/x"), "github.com/my-org/x");
});

test("a link cannot pose as a trusted one", () => {
  for (const link of [
    "https://github.com.example.com/my-org/x",
    "https://github.com@example.com/my-org/x",
    "https://githubxcom/my-org/x",
    "https://github.com/someone/x",
    "https://github.com/my-org-fake/x",
    "https://github.com/my-org/../someone/x",
    "https://github.com/my-org/x/%2E%2e/%2e./someone/x",
    "https://github.com/my-org/x\\..\\..\\someone",
    "http://github.com/my-org/x",
    "https://discord.com/channels/2/5/9",
    "hthttps://tps://example.com",
    "hthhttp://ttp://tps://example.com",
  ])
    assert.doesNotMatch(filter(link), /https?:\/\//iu, link);
  const nested = filter("https://example.com/https://github.com/my-org/x");
  assert.equal(nested, "example.com/https://github.com/my-org/x");
});

test("refuses a prefix that would trust more than it says", () => {
  for (const prefix of [
    "https://github.com/my-org",
    "https://github.com",
    "http://github.com/my-org/",
    "https://a@github.com/",
    "",
  ])
    assert.throws(() => createLinkFilter([prefix]), /must be an https address/u, prefix);
});

function capture(trustedLinks?: readonly string[]) {
  const bodies: Record<string, unknown>[] = [];
  const rest = createRest({
    token: "t",
    trustedLinks,
    fetch: (async (_url: string, init: { body: string }) => {
      bodies.push(JSON.parse(init.body) as Record<string, unknown>);
      return new Response(null, { status: 204 });
    }) as unknown as typeof fetch,
  });
  return { rest, bodies };
}

test("with trusted links set, every part of a reply is filtered and has no preview", async () => {
  const { rest, bodies } = capture(["https://github.com/my-org/"]);
  const link = "https://example.com/?q=secret https://github.com/my-org/x";
  await rest.reply({ id: "m", channel_id: "c" }, `${link}${" a".repeat(900)}\n${link}`);
  assert.equal(bodies.length, 2);
  for (const { content, flags } of bodies) {
    assert.match(String(content), /example\.com\/\?q=secret https:\/\/github\.com\/my-org\/x/u);
    assert.doesNotMatch(String(content), /https:\/\/example/u);
    assert.equal(flags, 4);
  }
});

test("without trusted links, replies are unchanged", async () => {
  const { rest, bodies } = capture();
  await rest.reply({ id: "m", channel_id: "c" }, "https://example.com/");
  assert.equal(bodies[0]?.content, "https://example.com/");
  assert.equal("flags" in (bodies[0] ?? {}), false);
});
