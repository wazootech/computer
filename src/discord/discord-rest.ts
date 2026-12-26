/** The few Discord REST calls the transport needs: post a reply, show typing, and read. */
import { createLinkFilter } from "./links.ts";

const MAX_REPLY_CHARS = 1900;
const MAX_REPLY_PARTS = 8;
const TYPING_REFRESH_MS = 8_000;
const READ_TIMEOUT_MS = 5_000;
/** Discord's SUPPRESS_EMBEDS message flag: no link previews. */
const NO_PREVIEWS = 1 << 2;

/** chunkReply splits a reply into Discord-sized parts, preferring line and word boundaries. */
export function chunkReply(text: string, size = MAX_REPLY_CHARS): readonly string[] {
  const parts: string[] = [];
  let rest = text.trim();
  while (rest.length > size) {
    let cut = rest.lastIndexOf("\n", size);
    if (cut < size * 0.5) cut = rest.lastIndexOf(" ", size);
    if (cut < size * 0.5) cut = size;
    parts.push(rest.slice(0, cut).trimEnd());
    rest = rest.slice(cut).trimStart();
  }
  if (rest.length > 0) parts.push(rest);
  return parts.slice(0, MAX_REPLY_PARTS);
}

/** RestOptions configures the REST client. */
export interface RestOptions {
  readonly token: string;
  readonly base?: string;
  /** Only links under these prefixes stay links, and none get a preview. Leave out to allow all. */
  readonly trustedLinks?: readonly string[];
  readonly fetch?: typeof fetch;
}

/** ReplyTarget is the message a reply answers. */
export interface ReplyTarget {
  readonly id: string;
  readonly channel_id: string;
  readonly guild_id?: string;
}

/** createRest returns the REST calls the transport makes: reply, keep typing, and get. */
export function createRest(options: RestOptions) {
  const doFetch = options.fetch ?? fetch;
  const filterLinks = options.trustedLinks && createLinkFilter(options.trustedLinks);
  const base = (options.base ?? "https://discord.com/api/v10").replace(/\/$/u, "");

  async function send(method: string, path: string, init: RequestInit): Promise<Response> {
    const response = await doFetch(`${base}${path}`, {
      method,
      headers: {
        authorization: `Bot ${options.token}`,
        "content-type": "application/json",
        "user-agent": "Computer (https://github.com/wazootech/computer, 0.0.0)",
      },
      ...init,
    });
    if (!response.ok)
      throw new Error(
        `discord ${method} ${path} -> ${String(response.status)} ${(await response.text()).slice(0, 200)}`,
      );
    return response;
  }

  async function post(path: string, body?: unknown): Promise<void> {
    await send("POST", path, body === undefined ? {} : { body: JSON.stringify(body) });
  }

  /** Reads one path. It gives up after a few seconds, so a slow read cannot hold up an answer. */
  async function get(path: string): Promise<unknown> {
    const response = await send("GET", path, { signal: AbortSignal.timeout(READ_TIMEOUT_MS) });
    return response.json();
  }

  /** Replies to a message. The first part threads onto it, and nothing in the text can ping anyone. */
  async function reply(target: ReplyTarget, text: string): Promise<number> {
    const parts = chunkReply(text);
    for (const [index, content] of parts.entries()) {
      const reference = {
        message_id: target.id,
        channel_id: target.channel_id,
        ...(target.guild_id === undefined ? {} : { guild_id: target.guild_id }),
        fail_if_not_exists: false,
      };
      await post(`/channels/${target.channel_id}/messages`, {
        // Filtered after the split, so cutting a link cannot leave a different one behind.
        content: filterLinks === undefined ? content : filterLinks(content),
        ...(filterLinks === undefined ? {} : { flags: NO_PREVIEWS }),
        allowed_mentions: { parse: [] },
        ...(index === 0 ? { message_reference: reference } : {}),
      });
    }
    return parts.length;
  }

  /** Shows "typing..." until the returned function is called. */
  function keepTyping(channelId: string): () => void {
    const beat = (): void => {
      void post(`/channels/${channelId}/typing`).catch(() => undefined);
    };
    beat();
    const timer = setInterval(beat, TYPING_REFRESH_MS);
    return () => {
      clearInterval(timer);
    };
  }

  return { post, get, reply, keepTyping };
}
