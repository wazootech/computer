/**
 * Lets the agent read further back in the conversation a question was asked in. The recent messages
 * are a fixed number, so the start of a long discussion can be missing. The agent asks for more only
 * when it needs them, and gets the messages just before the ones it could see.
 */
import type { Agent, AgentReply } from "./agent.ts";
import { type RecentContext, showEarlier } from "./recent.ts";

/** MAX_EARLIER_READS is how many times one question may read further back. */
export const MAX_EARLIER_READS = 2;

const READ_EARLIER =
  /<\s*read_earlier\b[^>]*>(?:[^<]{0,200}<\s*\/\s*read_earlier\s*>)?|<\s*\/\s*read_earlier\s*>/giu;

/**
 * splitEarlier takes the tag out of a reply. Only a reply that is nothing but the tag asks to read
 * further back. Anything next to it is an answer, which a second reply would replace.
 */
export function splitEarlier(reply: string): { visible: string; wanted: boolean } {
  const visible = reply.replace(READ_EARLIER, "").trim();
  return { visible, wanted: visible === "" && reply.trim() !== "" };
}

/** readBack answers the agent's requests for earlier messages, then returns its final reply. */
export async function readBack(
  agent: Agent,
  first: AgentReply,
  recent: RecentContext | undefined,
  log: (...parts: unknown[]) => void,
): Promise<AgentReply> {
  let answered = first;
  let context = recent;
  for (let left = MAX_EARLIER_READS - 1; splitEarlier(answered.reply).wanted; left -= 1) {
    const earlier: RecentContext | undefined = await context
      ?.earlier?.()
      .catch((error: unknown) => {
        log(`could not read further back: ${String(error)}`);
        return { messages: [], incomplete: true };
      });
    context = earlier;
    const more = left > 0 && earlier?.earlier !== undefined;
    answered = await agent.ask(showEarlier(earlier, more), answered.sessionId);
    if (!more) break;
  }
  return answered;
}
