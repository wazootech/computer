/**
 * Policy says who may reach a Discord bot. Admission is default-deny: the guild must be allowlisted, the author must not
 * be a bot or webhook, the message must mention the bot or reply to it, and the author must hold an
 * allowlisted role, be a listed owner, or the bridge must be open (rate limited instead).
 */
export interface Policy {
  readonly guildIds: readonly string[];
  readonly roleIds: readonly string[];
  /** Optional: empty means every channel in an admitted guild. A listed channel includes its threads. */
  readonly channelIds: readonly string[];
  /** Always admitted, with no role needed. */
  readonly ownerIds: readonly string[];
  /** Any member of an allowlisted guild may ask; the rate limits keep the cost bounded. */
  readonly open: boolean;
}

/** REPLY is Discord's message type for a reply. */
export const REPLY = 19;

/** IncomingMessage is the part of a Discord message that the transport reads. */
export interface IncomingMessage {
  readonly id: string;
  readonly channel_id: string;
  readonly guild_id?: string;
  readonly content?: string;
  readonly author?: {
    readonly id: string;
    readonly bot?: boolean;
    readonly username?: string;
    readonly global_name?: string | null;
  };
  readonly member?: { readonly roles?: readonly string[] };
  readonly webhook_id?: string;
  /** Discord's message type: 0 is a post, 19 a reply. */
  readonly type?: number;
  readonly message_reference?: { readonly message_id?: string; readonly channel_id?: string };
  /** The message this one replies to. Null when it was deleted, absent when not sent along. */
  readonly referenced_message?: IncomingMessage | null;
}

/**
 * admit returns the question with the mention stripped, or null when the message is not admitted.
 * `parentId` is the channel a thread belongs to; without it, a thread counts only by its own id.
 */
export function admit(
  message: IncomingMessage,
  botUserId: string,
  policy: Policy,
  parentId?: string,
): { readonly question: string } | null {
  const author = message.author;
  if (author === undefined || author.bot === true || message.webhook_id !== undefined) return null;
  const guildId = message.guild_id ?? "";
  if (guildId === "" || !policy.guildIds.includes(guildId)) return null;
  const places = [message.channel_id, parentId];
  if (policy.channelIds.length > 0 && !policy.channelIds.some((id) => places.includes(id)))
    return null;

  const holdsRole = (message.member?.roles ?? []).some((role) => policy.roleIds.includes(role));
  if (!policy.open && !holdsRole && !policy.ownerIds.includes(author.id)) return null;

  const content = message.content ?? "";
  const tag = new RegExp(`<@!?${botUserId}>`, "gu");
  const repliesToBot =
    botUserId !== "" &&
    message.type === REPLY &&
    message.referenced_message?.author?.id === botUserId;
  if (!repliesToBot && !tag.test(content)) return null;

  const question = content.replace(tag, " ").replace(/\s+/gu, " ").trim();
  return question === "" ? null : { question };
}
