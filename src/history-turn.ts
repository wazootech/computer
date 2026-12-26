/** The history side of one question: what to show, what to look up, and what to write down. */
import type { Question } from "./answer.ts";
import {
  type HistoryQuery,
  type HistoryStore,
  mayShow,
  showFound,
  showRecent,
  splitHistory,
  toSummary,
} from "./history.ts";

const RECENT_ENTRIES = 5;
const FOUND_ENTRIES = 10;
const MAX_SEARCH_WORDS = 10;

/** createHistoryTurns connects a store to the answerer. A failed store never blocks an answer. */
export function createHistoryTurns(store: HistoryStore, log: (...parts: unknown[]) => void) {
  const failed = (what: string, q: Question) => (error: unknown) => {
    const why = error instanceof Error ? error.message : String(error);
    log(`could not ${what} history for ${q.speaker.id}: ${why}`);
    return undefined;
  };

  async function find(q: Question, query: Omit<HistoryQuery, "conversationId">) {
    const { conversationId } = q;
    const entries = await store.find(q.speaker.id, { ...query, conversationId });
    // Checked again here, so a store with a bug cannot leak a private conversation.
    return entries.filter((entry) => mayShow(entry, conversationId));
  }

  return {
    /** Returns the block to show above the question. */
    async recent(q: Question): Promise<string> {
      return showRecent(await find(q, { limit: RECENT_ENTRIES }).catch(failed("read", q)));
    },
    /** Returns the search results to send back, or undefined when the reply asked for none. */
    async lookUp(q: Question, reply: string): Promise<string | undefined> {
      const { search } = splitHistory(reply);
      if (search === undefined) return undefined;
      const words = search.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? [];
      const query = { limit: FOUND_ENTRIES, words: [...new Set(words)].slice(0, MAX_SEARCH_WORDS) };
      return showFound(await find(q, query).catch(failed("search", q)));
    },
    /** Writes the exchange down. Without the agent's own summary, it keeps the question. */
    async record(q: Question, summary: string | undefined): Promise<void> {
      const entry = {
        at: new Date(),
        conversationId: q.conversationId,
        audience: (await q.readAudience?.().catch(failed("read the audience of", q))) ?? "private",
        summary: toSummary(summary ?? `asked: ${q.text}`),
        ...(q.link === undefined ? {} : { link: q.link }),
      };
      await store.append(q.speaker.id, entry).catch(failed("write", q));
    },
  };
}
