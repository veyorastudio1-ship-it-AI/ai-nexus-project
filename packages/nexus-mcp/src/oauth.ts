import crypto from "node:crypto";

const ACCESS_TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hour
const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const AUTH_CODE_TTL_MS = 2 * 60 * 1000; // 2 minutes
const CSRF_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_CLIENTS = 100;
const MAX_CODES = 100;
const MAX_TOKENS = 200;
const MAX_CSRF = 100;
const MAX_FAILED_ATTEMPTS = 8;
const LOCKOUT_WINDOW_MS = 5 * 60 * 1000; // 5 minutes

export interface RegisteredClient {
  clientId: string;
  clientSecret?: string;
  clientName: string;
  redirectUris: string[];
  tokenEndpointAuthMethod: "none" | "client_secret_post";
  createdAt: number;
}

interface AuthCodeRecord {
  code: string;
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  scope: string;
  expiresAt: number;
}

interface TokenRecord {
  token: string;
  clientId: string;
  scope: string;
  expiresAt: number;
}

interface CsrfRecord {
  nonce: string;
  expiresAt: number;
}

export function randomToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString("base64url");
}

export function safeEqual(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function computePkceS256(codeVerifier: string): string {
  return crypto.createHash("sha256").update(codeVerifier, "ascii").digest("base64url");
}

export function sanitizePublicUrl(raw: string | undefined): string | null {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    const isHttps = parsed.protocol === "https:";
    const isLoopbackHttp =
      parsed.protocol === "http:" &&
      (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost" || parsed.hostname === "[::1]");
    if (!isHttps && !isLoopbackHttp) return null;
    if (parsed.username || parsed.password) return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

export function isValidRedirectUri(raw: string): boolean {
  try {
    const parsed = new URL(raw);
    if (parsed.hash) return false;
    if (parsed.protocol === "https:") return true;
    if (
      parsed.protocol === "http:" &&
      (parsed.hostname === "127.0.0.1" || parsed.hostname === "localhost" || parsed.hostname === "[::1]")
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function pruneMap<K, V extends { expiresAt?: number; createdAt?: number }>(
  map: Map<K, V>,
  maxSize: number,
  now: number
): void {
  for (const [k, v] of map.entries()) {
    if (typeof v.expiresAt === "number" && v.expiresAt <= now) {
      map.delete(k);
    }
  }
  while (map.size > maxSize) {
    const firstKey = map.keys().next().value;
    if (firstKey === undefined) break;
    map.delete(firstKey);
  }
}

export class LocalOAuthStore {
  private readonly clients = new Map<string, RegisteredClient>();
  private readonly codes = new Map<string, AuthCodeRecord>();
  private readonly accessTokens = new Map<string, TokenRecord>();
  private readonly refreshTokens = new Map<string, TokenRecord>();
  private readonly csrfTokens = new Map<string, CsrfRecord>();
  private readonly failedAttempts = new Map<string, number[]>();

  registerClient(input: {
    clientName?: unknown;
    redirectUris?: unknown;
    tokenEndpointAuthMethod?: unknown;
  }): { client?: RegisteredClient; error?: string } {
    const now = Date.now();
    const rawUris = Array.isArray(input.redirectUris) ? input.redirectUris : [];
    const redirectUris = Array.from(
      new Set(
        rawUris
          .filter((u): u is string => typeof u === "string")
          .map((u) => u.trim())
          .filter(Boolean)
      )
    );
    if (redirectUris.length === 0) {
      return { error: "redirect_uris must include at least one valid HTTPS or loopback redirect URI." };
    }
    if (redirectUris.length > 10 || !redirectUris.every(isValidRedirectUri)) {
      return { error: "Invalid redirect_uri. Only https:// or loopback http:// URIs without fragments are allowed." };
    }
    const rawName = typeof input.clientName === "string" ? input.clientName.trim() : "";
    const clientName = rawName.slice(0, 80) || "MCP Client";
    const authMethod =
      input.tokenEndpointAuthMethod === "client_secret_post" ? "client_secret_post" : "none";

    const client: RegisteredClient = {
      clientId: `nexus_${randomToken(18)}`,
      ...(authMethod === "client_secret_post" ? { clientSecret: randomToken(24) } : {}),
      clientName,
      redirectUris,
      tokenEndpointAuthMethod: authMethod,
      createdAt: now,
    };
    this.clients.set(client.clientId, client);
    pruneMap(this.clients, MAX_CLIENTS, now);
    return { client };
  }

  getClient(clientId: string): RegisteredClient | undefined {
    return this.clients.get(clientId);
  }

  issueCsrfToken(): string {
    const now = Date.now();
    const nonce = randomToken(24);
    this.csrfTokens.set(nonce, { nonce, expiresAt: now + CSRF_TTL_MS });
    pruneMap(this.csrfTokens, MAX_CSRF, now);
    return nonce;
  }

  consumeCsrfToken(provided: string): boolean {
    const now = Date.now();
    if (!provided) return false;
    let matchedKey: string | undefined;
    for (const [key, record] of this.csrfTokens.entries()) {
      if (record.expiresAt > now && safeEqual(provided, key)) {
        matchedKey = key;
      }
    }
    if (!matchedKey) return false;
    this.csrfTokens.delete(matchedKey);
    return true;
  }

  isRateLimited(key: string): boolean {
    const now = Date.now();
    const hits = (this.failedAttempts.get(key) || []).filter((ts) => now - ts < LOCKOUT_WINDOW_MS);
    this.failedAttempts.set(key, hits);
    return hits.length >= MAX_FAILED_ATTEMPTS;
  }

  recordFailedAttempt(key: string): void {
    const now = Date.now();
    const hits = (this.failedAttempts.get(key) || []).filter((ts) => now - ts < LOCKOUT_WINDOW_MS);
    hits.push(now);
    this.failedAttempts.set(key, hits);
  }

  clearFailedAttempts(key: string): void {
    this.failedAttempts.delete(key);
  }

  issueAuthCode(params: {
    clientId: string;
    redirectUri: string;
    codeChallenge: string;
    scope: string;
  }): string {
    const now = Date.now();
    const code = randomToken(32);
    this.codes.set(code, {
      code,
      clientId: params.clientId,
      redirectUri: params.redirectUri,
      codeChallenge: params.codeChallenge,
      scope: params.scope || "mcp",
      expiresAt: now + AUTH_CODE_TTL_MS,
    });
    pruneMap(this.codes, MAX_CODES, now);
    return code;
  }

  exchangeAuthCode(params: {
    code: string;
    clientId: string;
    clientSecret?: string;
    redirectUri: string;
    codeVerifier: string;
  }): { accessToken: string; refreshToken: string; expiresIn: number; scope: string } | { error: string; errorDescription: string } {
    const now = Date.now();
    const record = this.codes.get(params.code);
    if (!record) {
      return { error: "invalid_grant", errorDescription: "Authorization code is invalid or already used." };
    }
    // Single-use: delete immediately on first exchange attempt
    this.codes.delete(params.code);

    if (record.expiresAt <= now) {
      return { error: "invalid_grant", errorDescription: "Authorization code has expired." };
    }
    if (!safeEqual(record.clientId, params.clientId)) {
      return { error: "invalid_grant", errorDescription: "client_id does not match authorization code." };
    }
    if (record.redirectUri !== params.redirectUri) {
      return { error: "invalid_grant", errorDescription: "redirect_uri does not match authorization code." };
    }
    const client = this.clients.get(record.clientId);
    if (!client) {
      return { error: "invalid_client", errorDescription: "Client is no longer registered." };
    }
    if (client.tokenEndpointAuthMethod === "client_secret_post") {
      if (!params.clientSecret || !client.clientSecret || !safeEqual(params.clientSecret, client.clientSecret)) {
        return { error: "invalid_client", errorDescription: "Invalid client_secret." };
      }
    }
    if (!params.codeVerifier || params.codeVerifier.length < 43 || params.codeVerifier.length > 128) {
      return { error: "invalid_grant", errorDescription: "Invalid PKCE code_verifier." };
    }
    const computed = computePkceS256(params.codeVerifier);
    if (!safeEqual(computed, record.codeChallenge)) {
      return { error: "invalid_grant", errorDescription: "PKCE code_verifier verification failed." };
    }

    return this.mintTokenPair(record.clientId, record.scope, now);
  }

  exchangeRefreshToken(params: {
    refreshToken: string;
    clientId?: string;
    clientSecret?: string;
  }): { accessToken: string; refreshToken: string; expiresIn: number; scope: string } | { error: string; errorDescription: string } {
    const now = Date.now();
    const record = this.refreshTokens.get(params.refreshToken);
    if (!record) {
      return { error: "invalid_grant", errorDescription: "Refresh token is invalid or revoked." };
    }
    // Rotate refresh token immediately
    this.refreshTokens.delete(params.refreshToken);

    if (record.expiresAt <= now) {
      return { error: "invalid_grant", errorDescription: "Refresh token has expired." };
    }
    if (params.clientId && !safeEqual(record.clientId, params.clientId)) {
      return { error: "invalid_grant", errorDescription: "client_id does not match refresh token." };
    }
    const client = this.clients.get(record.clientId);
    if (client && client.tokenEndpointAuthMethod === "client_secret_post") {
      if (!params.clientSecret || !client.clientSecret || !safeEqual(params.clientSecret, client.clientSecret)) {
        return { error: "invalid_client", errorDescription: "Invalid client_secret." };
      }
    }

    return this.mintTokenPair(record.clientId, record.scope, now);
  }

  verifyAccessToken(provided: string): boolean {
    if (!provided) return false;
    const now = Date.now();
    pruneMap(this.accessTokens, MAX_TOKENS, now);
    for (const [token, record] of this.accessTokens.entries()) {
      if (record.expiresAt > now && safeEqual(provided, token)) {
        return true;
      }
    }
    return false;
  }

  private mintTokenPair(
    clientId: string,
    scope: string,
    now: number
  ): { accessToken: string; refreshToken: string; expiresIn: number; scope: string } {
    const accessToken = randomToken(32);
    const refreshToken = randomToken(32);
    this.accessTokens.set(accessToken, {
      token: accessToken,
      clientId,
      scope,
      expiresAt: now + ACCESS_TOKEN_TTL_MS,
    });
    this.refreshTokens.set(refreshToken, {
      token: refreshToken,
      clientId,
      scope,
      expiresAt: now + REFRESH_TOKEN_TTL_MS,
    });
    pruneMap(this.accessTokens, MAX_TOKENS, now);
    pruneMap(this.refreshTokens, MAX_TOKENS, now);
    return {
      accessToken,
      refreshToken,
      expiresIn: Math.floor(ACCESS_TOKEN_TTL_MS / 1000),
      scope,
    };
  }
}

export function renderConsentPage(params: {
  clientName: string;
  scope: string;
  csrfToken: string;
  clientId: string;
  redirectUri: string;
  state: string;
  codeChallenge: string;
  codeChallengeMethod: string;
  errorMessage?: string;
}): string {
  const errHtml = params.errorMessage
    ? `<p class="error" role="alert">${escapeHtml(params.errorMessage)}</p>`
    : "";
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Authorize AI Nexus MCP</title>
<style>
  body { margin: 0; font-family: system-ui, -apple-system, sans-serif; background: #0b1020; color: #e2e8f0; display: grid; min-height: 100vh; place-items: center; padding: 16px; }
  .card { width: 100%; max-width: 420px; background: #111827; border: 1px solid #1f2937; border-radius: 16px; padding: 24px; box-sizing: border-box; }
  h1 { margin: 0 0 8px; font-size: 20px; color: #fff; }
  p { margin: 0 0 14px; font-size: 14px; line-height: 1.5; color: #cbd5e1; }
  .client { background: #0b1222; border: 1px solid #243044; border-radius: 10px; padding: 10px 12px; font-size: 13px; margin-bottom: 16px; }
  label { display: block; font-size: 12px; font-weight: 600; color: #94a3b8; margin-bottom: 6px; }
  input[type=password] { width: 100%; box-sizing: border-box; padding: 10px 12px; border-radius: 10px; border: 1px solid #334155; background: #0f172a; color: #fff; font-size: 14px; margin-bottom: 16px; }
  .actions { display: flex; gap: 10px; }
  button { flex: 1; padding: 10px 14px; border-radius: 10px; border: 0; font-size: 14px; font-weight: 600; cursor: pointer; }
  .approve { background: #2563eb; color: #fff; }
  .deny { background: #1f2937; color: #e2e8f0; }
  .error { background: #450a0a; border: 1px solid #991b1b; color: #fecaca; padding: 10px; border-radius: 10px; font-size: 13px; }
  .note { margin-top: 14px; font-size: 12px; color: #94a3b8; }
</style>
</head>
<body>
  <main class="card">
    <h1>Authorize AI Nexus MCP</h1>
    <p>An external AI client is requesting access to your allowlisted AI Nexus projects.</p>
    <div class="client">
      <div><strong>Client:</strong> ${escapeHtml(params.clientName)}</div>
      <div><strong>Scope:</strong> ${escapeHtml(params.scope || "mcp")}</div>
    </div>
    ${errHtml}
    <form method="POST" action="/oauth/authorize" autocomplete="off">
      <input type="hidden" name="csrf" value="${escapeHtml(params.csrfToken)}">
      <input type="hidden" name="client_id" value="${escapeHtml(params.clientId)}">
      <input type="hidden" name="redirect_uri" value="${escapeHtml(params.redirectUri)}">
      <input type="hidden" name="state" value="${escapeHtml(params.state)}">
      <input type="hidden" name="scope" value="${escapeHtml(params.scope)}">
      <input type="hidden" name="code_challenge" value="${escapeHtml(params.codeChallenge)}">
      <input type="hidden" name="code_challenge_method" value="${escapeHtml(params.codeChallengeMethod)}">
      <label for="passphrase">AI Nexus Bearer Token (owner passphrase)</label>
      <input id="passphrase" name="passphrase" type="password" required placeholder="Paste your token from AI Nexus Plugin settings">
      <div class="actions">
        <button class="deny" type="submit" name="action" value="deny" formnovalidate>Cancel</button>
        <button class="approve" type="submit" name="action" value="approve">Authorize</button>
      </div>
    </form>
    <p class="note">Only allowlisted projects are exposed. Handoff writes always go to your pending approval queue. Close the server to revoke OAuth sessions.</p>
  </main>
</body>
</html>`;
}
