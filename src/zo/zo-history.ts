/** HistoryItem is one entry in a Zo agent session history. */
export interface HistoryItem {
  readonly kind?: string;
  readonly turn_id?: string;
  readonly seq?: number;
  /** How the turn ended, on a `turn_ended` item. */
  readonly outcome?: string | null;
  readonly updates?: readonly {
    readonly sessionUpdate?: string;
    readonly content?: { readonly text?: unknown };
    readonly _meta?: { readonly zo?: { readonly messageId?: string } };
  }[];
}

/** turnOf returns the id of the turn that read a message, once one has. */
export function turnOf(items: readonly HistoryItem[], messageId: string): string | undefined {
  return items.find(
    ({ kind, updates }) =>
      kind === "input" && updates?.some((update) => update._meta?.zo?.messageId === messageId),
  )?.turn_id;
}

/** replyFromHistory returns the text of the newest turn: its `agent_message_chunk` updates, oldest first. */
export function replyFromHistory(items: readonly HistoryItem[]): string {
  const turn = items.find((item) => item.kind === "turn_ended")?.turn_id;
  return items
    .filter((item) => item.kind === "response" && item.turn_id === turn)
    .reverse()
    .flatMap((item) => item.updates ?? [])
    .filter((update) => update.sessionUpdate === "agent_message_chunk")
    .map((update) => (typeof update.content?.text === "string" ? update.content.text : ""))
    .join("");
}
