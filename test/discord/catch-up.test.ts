import assert from "node:assert/strict";
import { test } from "node:test";
import { createCatchUp } from "../../src/discord/catch-up.ts";
import type { IncomingMessage, Policy } from "../../src/discord/discord-policy.ts";

const BOT = "900";
const NOW = 1_800_000_000_000;
const idAt = (ms: number, extra = 0) =>
  String((BigInt(ms - 1_420_070_400_000) << 22n) + BigInt(extra));
const policy: Policy = {
  guildIds: ["g1"],
  roleIds: ["staff"],
  channelIds: [],
  ownerIds: [],
  open: false,
};
const asks = (id: string, author = "42", content = `<@${BOT}> hi`) => ({
  id,
  channel_id: "c1",
  content,
  author: { id: author },
});

function setup(messages: object[] | Error, over: Partial<Policy> = {}) {
  const paths: string[] = [];
  const got: IncomingMessage[] = [];
  const lines: string[] = [];
  const catchUp = createCatchUp({
    get: async (path) => {
      paths.push(path);
      if (path.endsWith("/channels"))
        return [
          { id: "c1", last_message_id: idAt(NOW - 1000) },
          { id: "quiet", last_message_id: idAt(NOW - 3_600_000) },
          { id: "empty", last_message_id: null },
        ];
      if (path.endsWith("/threads/active"))
        return { threads: [{ id: "hidden", last_message_id: idAt(NOW - 1000) }] };
      if (path.endsWith("/members/gone")) throw new Error("404");
      if (path.includes("/members/")) return { roles: ["staff"] };
      if (path.startsWith("/channels/hidden")) throw new Error("403");
      if (messages instanceof Error) throw messages;
      return messages;
    },
    policy: { ...policy, ...over },
    botUserId: () => BOT,
    onMessage: (message) => got.push(message),
    log: (...parts) => lines.push(parts.join(" ")),
    now: () => NOW,
  });
  return { catchUp, paths, got, lines };
}

test("hands over missed questions, oldest first, with the server and the author's roles", async () => {
  const [first, second] = [idAt(NOW - 9000), idAt(NOW - 2000)];
  const chat = asks(idAt(NOW - 3000), "43", "just chatting");
  const { catchUp, paths, got, lines } = setup([asks(second), chat, asks(first)]);
  await catchUp(NOW - 20_000);
  assert.deepEqual(
    got.map(({ id }) => id),
    [first, second],
  );
  assert.equal(got[0]?.guild_id, "g1");
  assert.deepEqual(got[0]?.member?.roles, ["staff"]);
  assert.ok(!paths.some((path) => path.includes("quiet") || path.includes("empty")));
  assert.ok(!paths.includes("/guilds/g1/members/43"));
  assert.match(lines.join("\n"), /missed messages in hidden: Error: 403/u);
  assert.match(lines.join("\n"), /caught up: 2 question/u);
});

test("looks back a little before the gap, and never more than ten minutes", async () => {
  for (const [since, start] of [
    [NOW - 20_000, NOW - 25_000],
    [NOW - 3_000_000, NOW - 600_000],
  ] as const) {
    const { catchUp, paths } = setup([]);
    await catchUp(since);
    assert.ok(paths.includes(`/channels/c1/messages?after=${idAt(start)}&limit=50`));
  }
});

test("an open bot does not look up roles", async () => {
  const { catchUp, paths, got } = setup([asks(idAt(NOW))], { open: true });
  await catchUp(NOW);
  assert.equal(got.length, 1);
  assert.ok(!paths.some((path) => path.includes("/members/")));
});

test("a failed read is logged and never thrown", async () => {
  const failed = setup(new Error("503"));
  await failed.catchUp(NOW);
  assert.match(failed.lines.join("\n"), /c1: Error: 503/u);
  const lines: string[] = [];
  await createCatchUp({
    get: () => Promise.reject(new Error("offline")),
    policy,
    botUserId: () => BOT,
    onMessage: () => assert.fail("no message to hand over"),
    log: (...parts) => lines.push(parts.join(" ")),
  })(NOW);
  assert.match(lines.join("\n"), /could not catch up.*offline/u);
});

test("one person who left does not cost the others their answer", async () => {
  const { catchUp, got, lines } = setup([asks(idAt(NOW), "gone"), asks(idAt(NOW, 1), "42")]);
  await catchUp(NOW);
  assert.deepEqual(
    got.map(({ author, member }) => [author?.id, member?.roles]),
    [
      ["gone", undefined],
      ["42", ["staff"]],
    ],
  );
  assert.match(lines.join("\n"), /roles of gone: Error: 404/u);
});
