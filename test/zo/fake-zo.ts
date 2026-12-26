/**
 * A stand-in for the Zo API that runs queued messages one turn at a time, on its own clock. Its
 * history has the shape the real service returned on 2026-12-26: each input names its message.
 */
import { createZoClient } from "../../src/zo/zo-agent.ts";

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200 });
const text = (sessionUpdate: string, value: string, messageId: string) => [
  { sessionUpdate, content: { text: value }, _meta: { zo: { messageId } } },
];

/** Work is how one turn goes: how long it takes, how it ends and how many tool calls it makes. */
interface Work {
  readonly ms: number;
  readonly outcome?: string;
  readonly tools?: number;
}

/** fakeZo returns a client whose agent answers "re: <question>", and the calls it received. */
export function fakeZo(work: Record<string, Work>, pageSize = 100, lag = 0) {
  let clock = 1_000_000;
  const read = new Map<string, number>();
  const calls: { action: string; workspace?: string; auth?: string; priority?: string }[] = [];
  const turns: { id: string; asked: string; starts: number; ends: number; work: Work }[] = [];
  const ended = () => turns.filter(({ ends }) => ends <= clock);

  function items() {
    const all = turns
      .filter(({ starts }) => starts <= clock)
      .flatMap(({ id, asked, ends, work: { outcome = "completed", tools = 0 } }) => {
        const turn = { turn_id: `t-${id}` };
        return [
          { ...turn, kind: "input", updates: text("user_message_chunk", asked, id) },
          ...Array.from({ length: tools }, () => ({ ...turn, kind: "tool", updates: [] })),
          ...(ends <= clock
            ? [
                {
                  ...turn,
                  kind: "response",
                  updates: text("agent_message_chunk", `re: ${asked}`, "r"),
                },
                { ...turn, kind: "turn_ended", outcome },
              ]
            : []),
        ];
      });
    return all.toReversed();
  }

  function answer(action: string, input: { content?: { text: string }[] }, cursor = 0) {
    if (action === "zo.agent.send") {
      const asked = input.content?.[0]?.text ?? "";
      const id = `m${String(turns.length + 1)}`;
      const starts = Math.max(clock, turns.at(-1)?.ends ?? 0);
      const job = work[asked] ?? { ms: 1000 };
      turns.push({ id, asked, starts, ends: starts + job.ms, work: job });
      return { session_id: "s1", message_id: id };
    }
    if (action === "zo.agent_session.get") {
      const last = ended().at(-1);
      return { last_turn_ended_at: last ? new Date(last.ends).toISOString() : null };
    }
    // For the first `lag` reads after a turn ends, the history does not show its end.
    const last = ended().at(-1)?.id ?? "";
    read.set(last, (read.get(last) ?? 0) + 1);
    if ((read.get(last) ?? 0) <= lag) return { items: [], next_cursor: null };
    const next = cursor + pageSize;
    return {
      items: items().slice(cursor, next),
      next_cursor: next < items().length ? String(next) : null,
    };
  }

  const client = createZoClient({
    workspaceId: "wsp_1",
    clientId: "id",
    clientSecret: "secret",
    fetch: (async (url: string | URL | Request, init?: RequestInit) => {
      if (String(url).endsWith("/oauth/token")) return json({ access_token: "tok" });
      const headers = init?.headers as Record<string, string>;
      const { action, input, options } = JSON.parse(String(init?.body)) as {
        action: string;
        input: { content?: { text: string }[]; priority?: string };
        options: { query?: { cursor?: string } };
      };
      calls.push({
        action,
        workspace: headers["zo-workspace-id"],
        auth: headers.authorization,
        priority: input.priority,
      });
      return json({ result: answer(action, input, Number(options.query?.cursor ?? 0)) });
    }) as typeof fetch,
    sleep: async (ms) => void (clock += ms),
    now: () => clock,
  });
  return { client, calls };
}
