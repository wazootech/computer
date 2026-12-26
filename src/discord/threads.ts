/** Finds the channel a thread belongs to, so a policy that lists a channel covers its threads. */
import type { IncomingMessage } from "./discord-policy.ts";

const THREADS = [10, 11, 12]; // announcement, public and private threads

/** ParentDeps is what the parent reader needs. */
export interface ParentDeps {
  /** GETs a Discord API path and returns the parsed body. */
  readonly get: (path: string) => Promise<unknown>;
  readonly log: (...parts: unknown[]) => void;
}

/** createParentReader returns a function that gives a thread's channel, or undefined. It never rejects. */
export function createParentReader({ get, log }: ParentDeps) {
  const known = new Map<string, string | undefined>(); // a thread never changes channel

  return async function readParent({ channel_id: id }: IncomingMessage) {
    if (known.has(id)) return known.get(id);
    try {
      const channel = (await get(`/channels/${id}`)) as { type?: number; parent_id?: string };
      // Other channels have a parent too: their category, which is not a place to talk.
      const parent = THREADS.includes(channel.type ?? -1) ? channel.parent_id : undefined;
      known.set(id, parent);
      return parent;
    } catch (error) {
      log(`could not tell which channel ${id} belongs to: ${String(error)}`);
      return undefined;
    }
  };
}
