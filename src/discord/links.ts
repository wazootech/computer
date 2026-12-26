/**
 * Keeps an agent from sending data out through a link. Discord fetches the links in a message to
 * build previews, with nobody clicking them, so text steered into a web address could reach a
 * stranger's server. A bot that reads private data should allow only links it trusts.
 */

const PREFIX = /^https:\/\/[^\s/@\\]+\/(?:[^\s\\]*\/)?$/u;
const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\/-]/gu, "\\$&");

/**
 * createLinkFilter returns a function that turns every web link into plain text, except those under
 * a trusted prefix such as "https://github.com/my-org/". Each prefix must end with a slash.
 */
export function createLinkFilter(trusted: readonly string[]): (text: string) => string {
  for (const prefix of trusted)
    if (!PREFIX.test(prefix))
      throw new Error(`a trusted link must be an https address that ends with "/": ${prefix}`);
  // Going up a folder, plainly or encoded, or a backslash can lead out of the prefix.
  const inside = String.raw`(?!\.\.|[^\s]*(?:\/\.\.|%2e|\\))`;
  const exempt = trusted.length === 0 ? "" : `(?!(?:${trusted.map(escape).join("|")})${inside})`;
  const scheme = new RegExp(`${exempt}https?://`, "gi");

  return function filter(text) {
    let before: string;
    let after = text;
    // Removing one scheme can join the text around it into another, so repeat until none is left.
    do {
      before = after;
      after = before.replace(scheme, "");
    } while (after !== before);
    return after;
  };
}
