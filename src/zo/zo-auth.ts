/**
 * Short-lived bearer tokens for the Zo System API, minted from a service account's client
 * credentials and reused until shortly before they expire.
 */

const DEFAULT_AUTH = "https://auth.zo.computer/zo-system-api";
const TOKEN_REUSE_MS = 3 * 60_000; // tokens last at most five minutes

/** ZoAgentCredentials is a Zo service account, plus overrides for tests. */
export interface ZoAgentCredentials {
  readonly workspaceId: string;
  readonly clientId: string;
  readonly clientSecret: string;
  readonly apiBase?: string;
  readonly authBase?: string;
  readonly fetch?: typeof fetch;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly now?: () => number;
}

/** ZoCallError is a failed Zo call, with the HTTP status and Zo's error code. */
export type ZoCallError = Error & { readonly status: number; readonly code: string };

/** callError builds a ZoCallError. */
export function callError(action: string, status: number, code: string): ZoCallError {
  return Object.assign(new Error(`${action} -> ${String(status)} ${code}`), { status, code });
}

/** TokenSource hands out a bearer token, minting a new one when the cached one is old. */
export interface TokenSource {
  get(): Promise<string>;
  /** Drops the cached token, so the next get mints a fresh one. */
  reset(): void;
}

/** createTokenSource mints tokens for the given API base with client credentials. */
export function createTokenSource(credentials: ZoAgentCredentials, apiBase: string): TokenSource {
  const doFetch = credentials.fetch ?? fetch;
  const now = credentials.now ?? Date.now;
  const authBase = (credentials.authBase ?? DEFAULT_AUTH).replace(/\/+$/u, "");
  let cached: { token: string; at: number } | undefined;

  return {
    async get() {
      if (cached !== undefined && now() - cached.at < TOKEN_REUSE_MS) return cached.token;
      const response = await doFetch(`${authBase}/oauth/token`, {
        method: "POST",
        body: new URLSearchParams({
          grant_type: "client_credentials",
          client_id: credentials.clientId,
          client_secret: credentials.clientSecret,
          resource: apiBase,
        }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        access_token?: unknown;
        error?: unknown;
      };
      if (!response.ok || typeof body.access_token !== "string") {
        throw callError("oauth token", response.status, String(body.error ?? "no access_token"));
      }
      cached = { token: body.access_token, at: now() };
      return cached.token;
    },
    reset() {
      cached = undefined;
    },
  };
}
