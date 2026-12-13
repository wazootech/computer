/** HistoryItem is one entry in a Zo agent session history. */
export interface HistoryItem {
  readonly kind?: string;
  readonly turn_id?: string;
  readonly updates?: readonly { sessionUpdate?: string; content?: { text?: unknown } }[];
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
