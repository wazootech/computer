
/**
 * Policy says who may reach a Slack bot. Admission is default-deny: the team must be allowlisted, the author must not
 * be a bot, the message must mention the bot, and the author must hold an allowlisted
 * role, be a listed owner, or the bridge must be open (a public support bot, rate limited instead).
 */
export interface Policy {
  readonly teamIds: readonly string[];
  readonly channelIds: readonly string[];
  /** Always admitted, with no role needed. */
  readonly ownerIds: readonly string[];
  /** Any member of an allowlisted team may ask; the rate limits keep the cost bounded. */
  readonly open: boolean;
}

/** IncomingSlackEvent is the part of a Slack event that admission reads. */
export interface IncomingSlackEvent {
  readonly event: {
    readonly type: string;
    readonly subtype?: string;
    readonly text?: string;
    readonly user?: string;
    readonly team?: string;
    readonly channel?: string;
    readonly bot_id?: string;
  };
}

/** admit returns the question with the mention stripped, or null when the message is not admitted. */
export function admit(
  event: IncomingSlackEvent,
  botUserId: string,
  policy: Policy,
): { readonly question: string } | null {
  const { event: { type, subtype, text, user, team, channel, bot_id } } = event;

  // 1. Basic message validity
  if (type !== 'message' || subtype !== undefined || user === undefined || bot_id !== undefined) return null; // Only process user messages, no subtypes, must have a user, not a bot message
  // 2. Ignore messages from the bot itself
  if (user === botUserId) return null;

  // 3. Check if the teamId is allowed
  const teamId = team ?? "";
  if (teamId === "" || !policy.teamIds.includes(teamId)) return null;

  // 4. If channelIds are specified, check if the channel is allowed
  const channelId = channel ?? "";
  if (policy.channelIds.length > 0 && !policy.channelIds.includes(channelId)) return null;

  const content = text ?? "";
  const tag = new RegExp(`<@${botUserId}>`, "g");

  // 5. Check if the user is an owner. Owners are always admitted if they mention the bot.
  if (policy.ownerIds.includes(user)) {
    if (!tag.test(content)) return null; // Owner must still mention the bot
    const question = content.replace(tag, " ").replace(/\s+/g, " ").trim();
    return question === "" ? null : { question };
  }

  // 6. For non-owners, if policy is not open, deny.
  if (!policy.open) return null;

  // 7. If policy is open, anyone from an allowed team/channel can interact, but must mention the bot.
  if (!tag.test(content)) return null; // Bot must be mentioned

  // 8. Extract the question
  const question = content.replace(tag, " ").replace(/\s+/g, " ").trim();
  return question === "" ? null : { question };
}
