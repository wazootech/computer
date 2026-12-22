/**
 * Remembers which recent messages an agent session already holds, so a follow-up is not shown the
 * same messages twice. It lives in memory: after a restart a few messages may be repeated.
 */
import type { RecentMessage } from "./recent.ts";

/** Turn is one question as a session is about to see it. */
export interface Turn {
  /** The key the session is stored under. */
  readonly key: string;
  /** The agent session the turn continues, if any. */
  readonly sessionId: string | undefined;
  readonly messageId?: string;
  readonly recent: readonly RecentMessage[];
}

/** View is what one session has seen of the latest window of messages. */
interface View {
  readonly sessionId: string;
  /** "asked" for a question put to this session, "shown" for one quoted as a recent message. */
  readonly seen: ReadonlyMap<string, "asked" | "shown">;
}

const MAX_VIEWS = 1000;

/** createSessionViews tracks what each session has seen. */
export function createSessionViews() {
  const views = new Map<string, View>();

  function seenBy(turn: Turn): View["seen"] {
    const view = views.get(turn.key);
    // An agent that started a new session has lost what the old one was shown.
    return view !== undefined && view.sessionId === turn.sessionId ? view.seen : new Map();
  }

  /** Returns the messages the session has not seen. The message replied to always stays. */
  function unseen(turn: Turn): readonly RecentMessage[] {
    const seen = seenBy(turn);
    return turn.recent.filter((message) => {
      if (message.isReplyTarget === true) return true;
      const ownReply = message.author === "self" && seen.get(message.replyToId ?? "") === "asked";
      return !ownReply && !seen.has(message.id);
    });
  }

  /** Records a turn the agent answered in the session `answeredIn`. */
  function record(turn: Turn, answeredIn: string): void {
    const continued = answeredIn === turn.sessionId;
    const before: View["seen"] = continued ? seenBy(turn) : new Map();
    // A replacement session holds only what this turn showed it.
    const held = continued ? turn.recent : unseen(turn);
    const seen = new Map<string, "asked" | "shown">();
    // Only the latest window can come back, so older ids are dropped here.
    for (const { id } of held) seen.set(id, before.get(id) ?? "shown");
    if (turn.messageId !== undefined) seen.set(turn.messageId, "asked");
    views.delete(turn.key);
    views.set(turn.key, { sessionId: answeredIn, seen });
    if (views.size > MAX_VIEWS) views.delete(views.keys().next().value as string);
  }

  return { unseen, record };
}
