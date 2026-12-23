#!/usr/bin/env node
import fs from "node:fs";
import http from "node:http";
import { pathToFileURL } from "node:url";
import { appendAuditLog } from "./audit.ts";
import {
  MIN_BEARER_TOKEN_LENGTH,
  isOriginAllowed,
  loadHttpConfig,
  sanitizePort,
} from "./httpConfig.ts";
import {
  LocalOAuthStore,
  renderConsentPage,
  safeEqual,
  sanitizePublicUrl,
} from "./oauth.ts";
import { resolveNexusPaths, type ResolvedNexusPaths } from "./paths.ts";
import { handleJsonRpcMessage, type JsonRpcRequest, type JsonRpcResponse } from "./server.ts";

const MAX_BODY_BYTES = 256 * 1024; // 256 KB
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1"]);

function isAllowedHostHeader(
  hostHeader: string | undefined,
  allowedPublicHostname?: string
): boolean {
  if (!hostHeader) return true;
  const trimmed = hostHeader.trim().toLowerCase();
  if (trimmed.startsWith("[::1]")) {
    return trimmed === "[::1]" || /^\[::1\]:\d+$/.test(trimmed);
  }
  const hostname = trimmed.split(":")[0];
  if (hostname === "127.0.0.1" || hostname === "localhost") {
    return true;
  }
  if (allowedPublicHostname && hostname === allowedPublicHostname.toLowerCase()) {
    return true;
  }
  return false;
}

function sendJson(
  res: http.ServerResponse,
  statusCode: number,
  body: unknown,
  extraHeaders: Record<string, string> = {}
): void {
  const payload = JSON.stringify(body);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Length": String(Buffer.byteLength(payload, "utf8")),
    ...extraHeaders,
  });
  res.end(payload);
}

function safeRedirectOrigin(redirectUri: string): string | undefined {
  try {
    const parsed = new URL(redirectUri);
    const isLoopback =
      parsed.hostname === "127.0.0.1" ||
      parsed.hostname === "localhost" ||
      parsed.hostname === "[::1]";
    if (parsed.protocol === "https:" || (parsed.protocol === "http:" && isLoopback)) {
      return parsed.origin;
    }
    return undefined;
  } catch {
    return undefined;
  }
}

function sendHtml(
  res: http.ServerResponse,
  statusCode: number,
  html: string,
  formActionOrigin?: string
): void {
  const formAction = formActionOrigin ? `'self' ${formActionOrigin}` : "'self'";
  res.writeHead(statusCode, {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": `default-src 'none'; style-src 'unsafe-inline'; form-action ${formAction}; frame-ancestors 'none'`,
    "Content-Length": String(Buffer.byteLength(html, "utf8")),
  });
  res.end(html);
}

function sendRedirect(res: http.ServerResponse, location: string): void {
  res.writeHead(302, {
    Location: location,
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
  });
  res.end();
}

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let total = 0;
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        reject(new Error("BODY_TOO_LARGE"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      resolve(Buffer.concat(chunks).toString("utf8"));
    });
    req.on("error", reject);
  });
}

function parseFormOrJsonBody(raw: string, contentType: string): Record<string, string> {
  if (contentType.includes("application/json")) {
    const obj = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(obj || {})) {
      if (typeof v === "string") out[k] = v;
    }
    return out;
  }
  const params = new URLSearchParams(raw);
  const out: Record<string, string> = {};
  for (const [k, v] of params.entries()) {
    out[k] = v;
  }
  return out;
}

function resolveIssuer(req: http.IncomingMessage, publicOrigin: string | null): string {
  if (publicOrigin) return publicOrigin;
  const host = typeof req.headers.host === "string" && req.headers.host.trim()
    ? req.headers.host.trim()
    : `127.0.0.1:${DEFAULT_FALLBACK_PORT}`;
  return `http://${host}`;
}

const DEFAULT_FALLBACK_PORT = 39120;

export interface HttpServerOptions {
  host?: string;
  port?: number;
  allowRemoteBind?: boolean;
  ignoreEnabledFlag?: boolean;
  publicUrl?: string;
}

export function createMcpHttpServer(paths: ResolvedNexusPaths, options: HttpServerOptions = {}) {
  const oauth = new LocalOAuthStore();
  const publicOrigin = sanitizePublicUrl(options.publicUrl);
  const publicHostname = publicOrigin ? new URL(publicOrigin).hostname : undefined;

  const server = http.createServer(async (req, res) => {
    const method = req.method || "GET";
    const parsedUrl = new URL(req.url || "/", "http://127.0.0.1");
    const pathname = parsedUrl.pathname;

    if (
      !options.allowRemoteBind &&
      !isAllowedHostHeader(
        typeof req.headers.host === "string" ? req.headers.host : undefined,
        publicHostname
      )
    ) {
      appendAuditLog(paths.auditLogPath, {
        transport: "http",
        client: String(req.headers.host || "unknown-host"),
        tool: "http:host",
        outcome: "denied",
        summary: "Blocked unexpected Host header on loopback HTTP server",
      });
      sendJson(res, 403, { error: "Host not allowed." });
      return;
    }

    const issuer = resolveIssuer(req, publicOrigin);
    const resourceUrl = `${issuer}/mcp`;
    const resourceMetadataUrl = `${issuer}/.well-known/oauth-protected-resource`;

    const origin = typeof req.headers.origin === "string" ? req.headers.origin : undefined;
    const { config, error: cfgError } = loadHttpConfig(paths.httpConfigPath);
    if (cfgError) {
      sendJson(res, 500, { error: "HTTP config is invalid." });
      return;
    }

    // OAuth discovery & authorization endpoints
    const isOAuthPublicEndpoint =
      pathname === "/.well-known/oauth-protected-resource" ||
      pathname === "/.well-known/oauth-protected-resource/mcp" ||
      pathname === "/.well-known/oauth-authorization-server" ||
      pathname === "/oauth/register" ||
      pathname === "/oauth/authorize" ||
      pathname === "/oauth/token";

    const corsHeaders: Record<string, string> = {};
    if (origin && (isOriginAllowed(origin, config.allowedOrigins) || isOAuthPublicEndpoint)) {
      if (isOriginAllowed(origin, config.allowedOrigins)) {
        corsHeaders["Access-Control-Allow-Origin"] = origin;
        corsHeaders["Vary"] = "Origin";
        corsHeaders["Access-Control-Allow-Methods"] = "POST, GET, OPTIONS";
        corsHeaders["Access-Control-Allow-Headers"] = "Authorization, Content-Type";
      }
    }

    if (!isOAuthPublicEndpoint && origin && !isOriginAllowed(origin, config.allowedOrigins)) {
      appendAuditLog(paths.auditLogPath, {
        transport: "http",
        client: origin,
        tool: "http:origin",
        outcome: "denied",
        summary: "Blocked disallowed browser origin",
      });
      sendJson(res, 403, { error: "Origin not allowed." });
      return;
    }

    if (method === "OPTIONS") {
      res.writeHead(204, corsHeaders);
      res.end();
      return;
    }

    if (method === "GET" && pathname === "/health") {
      sendJson(
        res,
        200,
        {
          ok: true,
          transport: "http",
          enabled: options.ignoreEnabledFlag ? true : config.enabled,
          oauthEnabled: true,
        },
        corsHeaders
      );
      return;
    }

    // RFC 9728 Protected Resource Metadata
    if (
      method === "GET" &&
      (pathname === "/.well-known/oauth-protected-resource" ||
        pathname === "/.well-known/oauth-protected-resource/mcp")
    ) {
      sendJson(
        res,
        200,
        {
          resource: resourceUrl,
          authorization_servers: [issuer],
          bearer_methods_supported: ["header"],
          scopes_supported: ["mcp"],
        },
        corsHeaders
      );
      return;
    }

    // RFC 8414 Authorization Server Metadata
    if (method === "GET" && pathname === "/.well-known/oauth-authorization-server") {
      sendJson(
        res,
        200,
        {
          issuer,
          authorization_endpoint: `${issuer}/oauth/authorize`,
          token_endpoint: `${issuer}/oauth/token`,
          registration_endpoint: `${issuer}/oauth/register`,
          response_types_supported: ["code"],
          grant_types_supported: ["authorization_code", "refresh_token"],
          code_challenge_methods_supported: ["S256"],
          token_endpoint_auth_methods_supported: ["none", "client_secret_post"],
          scopes_supported: ["mcp"],
        },
        corsHeaders
      );
      return;
    }

    // RFC 7591 Dynamic Client Registration
    if (method === "POST" && pathname === "/oauth/register") {
      if (!options.ignoreEnabledFlag && !config.enabled) {
        sendJson(res, 503, { error: "Local HTTP MCP endpoint is disabled." }, corsHeaders);
        return;
      }
      let rawBody: string;
      try {
        rawBody = await readBody(req);
      } catch {
        sendJson(res, 413, { error: "Request body too large." }, corsHeaders);
        return;
      }
      let parsed: Record<string, unknown>;
      try {
        parsed = JSON.parse(rawBody || "{}") as Record<string, unknown>;
      } catch {
        sendJson(res, 400, { error: "invalid_client_metadata", error_description: "Invalid JSON body." }, corsHeaders);
        return;
      }
      const { client, error } = oauth.registerClient({
        clientName: parsed.client_name,
        redirectUris: parsed.redirect_uris,
        tokenEndpointAuthMethod: parsed.token_endpoint_auth_method,
      });
      if (error || !client) {
        sendJson(res, 400, { error: "invalid_client_metadata", error_description: error }, corsHeaders);
        return;
      }
      appendAuditLog(paths.auditLogPath, {
        transport: "http",
        client: client.clientName,
        tool: "oauth:register",
        outcome: "allowed",
        summary: `Registered OAuth client (${client.redirectUris.length} redirect URI)`,
      });
      sendJson(
        res,
        201,
        {
          client_id: client.clientId,
          ...(client.clientSecret ? { client_secret: client.clientSecret } : {}),
          client_name: client.clientName,
          redirect_uris: client.redirectUris,
          grant_types: ["authorization_code", "refresh_token"],
          response_types: ["code"],
          token_endpoint_auth_method: client.tokenEndpointAuthMethod,
        },
        corsHeaders
      );
      return;
    }

    // OAuth 2.1 Authorization Endpoint (Consent Form)
    if (pathname === "/oauth/authorize" && method === "GET") {
      if (!options.ignoreEnabledFlag && !config.enabled) {
        sendJson(res, 503, { error: "Local HTTP MCP endpoint is disabled." });
        return;
      }
      if (config.bearerToken.length < MIN_BEARER_TOKEN_LENGTH) {
        sendJson(res, 503, { error: "Bearer token is not configured (minimum 32 characters)." });
        return;
      }
      const clientId = parsedUrl.searchParams.get("client_id") || "";
      const redirectUri = parsedUrl.searchParams.get("redirect_uri") || "";
      const responseType = parsedUrl.searchParams.get("response_type") || "";
      const state = parsedUrl.searchParams.get("state") || "";
      const scope = parsedUrl.searchParams.get("scope") || "mcp";
      const codeChallenge = parsedUrl.searchParams.get("code_challenge") || "";
      const codeChallengeMethod = parsedUrl.searchParams.get("code_challenge_method") || "";

      const client = oauth.getClient(clientId);
      if (!client || !client.redirectUris.includes(redirectUri)) {
        sendJson(res, 400, { error: "invalid_request", error_description: "Unknown client_id or redirect_uri." });
        return;
      }
      if (responseType !== "code") {
        const redir = new URL(redirectUri);
        redir.searchParams.set("error", "unsupported_response_type");
        if (state) redir.searchParams.set("state", state);
        sendRedirect(res, redir.toString());
        return;
      }
      if (!codeChallenge || codeChallengeMethod !== "S256") {
        const redir = new URL(redirectUri);
        redir.searchParams.set("error", "invalid_request");
        redir.searchParams.set("error_description", "PKCE S256 is required.");
        if (state) redir.searchParams.set("state", state);
        sendRedirect(res, redir.toString());
        return;
      }

      const csrfToken = oauth.issueCsrfToken();
      sendHtml(
        res,
        200,
        renderConsentPage({
          clientName: client.clientName,
          scope,
          csrfToken,
          clientId,
          redirectUri,
          state,
          codeChallenge,
          codeChallengeMethod,
        })
      ,
        safeRedirectOrigin(redirectUri)
      );
      return;
    }

    if (pathname === "/oauth/authorize" && method === "POST") {
      if (!options.ignoreEnabledFlag && !config.enabled) {
        sendJson(res, 503, { error: "Local HTTP MCP endpoint is disabled." });
        return;
      }
      let rawBody: string;
      try {
        rawBody = await readBody(req);
      } catch {
        sendJson(res, 413, { error: "Request body too large." });
        return;
      }
      const form = parseFormOrJsonBody(rawBody, String(req.headers["content-type"] || "").toLowerCase());
      const clientId = form.client_id || "";
      const redirectUri = form.redirect_uri || "";
      const state = form.state || "";
      const scope = form.scope || "mcp";
      const codeChallenge = form.code_challenge || "";
      const codeChallengeMethod = form.code_challenge_method || "";
      const csrf = form.csrf || "";
      const action = form.action || "";
      const passphrase = (form.passphrase || "").trim();

      const client = oauth.getClient(clientId);
      if (!client || !client.redirectUris.includes(redirectUri)) {
        sendJson(res, 400, { error: "invalid_request", error_description: "Unknown client_id or redirect_uri." });
        return;
      }
      if (!oauth.consumeCsrfToken(csrf)) {
        sendHtml(
          res,
          403,
          renderConsentPage({
            clientName: client.clientName,
            scope,
            csrfToken: oauth.issueCsrfToken(),
            clientId,
            redirectUri,
            state,
            codeChallenge,
            codeChallengeMethod,
            errorMessage: "Session expired. Please try authorizing again.",
          })
        ,
        safeRedirectOrigin(redirectUri)
      );
        return;
      }

      if (action !== "approve") {
        const redir = new URL(redirectUri);
        redir.searchParams.set("error", "access_denied");
        if (state) redir.searchParams.set("state", state);
        appendAuditLog(paths.auditLogPath, {
          transport: "http",
          client: client.clientName,
          tool: "oauth:authorize",
          outcome: "denied",
          summary: "User cancelled OAuth authorization",
        });
        sendRedirect(res, redir.toString());
        return;
      }

      const rateKey = String(req.headers["cf-connecting-ip"] || req.socket.remoteAddress || "global");
      if (oauth.isRateLimited(rateKey)) {
        appendAuditLog(paths.auditLogPath, {
          transport: "http",
          client: client.clientName,
          tool: "oauth:authorize",
          outcome: "denied",
          summary: "Blocked OAuth authorization due to repeated failed attempts",
        });
        sendHtml(
          res,
          429,
          renderConsentPage({
            clientName: client.clientName,
            scope,
            csrfToken: oauth.issueCsrfToken(),
            clientId,
            redirectUri,
            state,
            codeChallenge,
            codeChallengeMethod,
            errorMessage: "Too many failed attempts. Please wait 5 minutes and try again.",
          })
        ,
        safeRedirectOrigin(redirectUri)
      );
        return;
      }

      if (config.bearerToken.length < MIN_BEARER_TOKEN_LENGTH || !safeEqual(passphrase, config.bearerToken)) {
        oauth.recordFailedAttempt(rateKey);
        appendAuditLog(paths.auditLogPath, {
          transport: "http",
          client: client.clientName,
          tool: "oauth:authorize",
          outcome: "denied",
          summary: "Rejected OAuth authorization (invalid owner passphrase)",
        });
        sendHtml(
          res,
          401,
          renderConsentPage({
            clientName: client.clientName,
            scope,
            csrfToken: oauth.issueCsrfToken(),
            clientId,
            redirectUri,
            state,
            codeChallenge,
            codeChallengeMethod,
            errorMessage: "Invalid Bearer token. Copy the exact token from AI Nexus Plugin settings.",
          })
        ,
        safeRedirectOrigin(redirectUri)
      );
        return;
      }

      if (!codeChallenge || codeChallengeMethod !== "S256") {
        sendJson(res, 400, { error: "invalid_request", error_description: "PKCE S256 is required." });
        return;
      }

      oauth.clearFailedAttempts(rateKey);
      const code = oauth.issueAuthCode({
        clientId: client.clientId,
        redirectUri,
        codeChallenge,
        scope,
      });
      appendAuditLog(paths.auditLogPath, {
        transport: "http",
        client: client.clientName,
        tool: "oauth:authorize",
        outcome: "allowed",
        summary: "Issued single-use OAuth authorization code",
      });
      const redir = new URL(redirectUri);
      redir.searchParams.set("code", code);
      if (state) redir.searchParams.set("state", state);
      sendRedirect(res, redir.toString());
      return;
    }

    // OAuth 2.1 Token Endpoint
    if (pathname === "/oauth/token" && method === "POST") {
      if (!options.ignoreEnabledFlag && !config.enabled) {
        sendJson(res, 503, { error: "Local HTTP MCP endpoint is disabled." }, corsHeaders);
        return;
      }
      let rawBody: string;
      try {
        rawBody = await readBody(req);
      } catch {
        sendJson(res, 413, { error: "invalid_request", error_description: "Request body too large." }, corsHeaders);
        return;
      }
      let body: Record<string, string>;
      try {
        body = parseFormOrJsonBody(rawBody, String(req.headers["content-type"] || "").toLowerCase());
      } catch {
        sendJson(res, 400, { error: "invalid_request", error_description: "Invalid token request body." }, corsHeaders);
        return;
      }

      const grantType = body.grant_type || "";
      if (grantType === "authorization_code") {
        const result = oauth.exchangeAuthCode({
          code: body.code || "",
          clientId: body.client_id || "",
          clientSecret: body.client_secret,
          redirectUri: body.redirect_uri || "",
          codeVerifier: body.code_verifier || "",
        });
        if ("error" in result) {
          sendJson(res, 400, { error: result.error, error_description: result.errorDescription }, corsHeaders);
          return;
        }
        appendAuditLog(paths.auditLogPath, {
          transport: "http",
          client: body.client_id || "oauth-client",
          tool: "oauth:token",
          outcome: "allowed",
          summary: "Exchanged authorization code for OAuth access token",
        });
        sendJson(
          res,
          200,
          {
            access_token: result.accessToken,
            token_type: "Bearer",
            expires_in: result.expiresIn,
            refresh_token: result.refreshToken,
            scope: result.scope,
          },
          corsHeaders
        );
        return;
      }

      if (grantType === "refresh_token") {
        const result = oauth.exchangeRefreshToken({
          refreshToken: body.refresh_token || "",
          clientId: body.client_id,
          clientSecret: body.client_secret,
        });
        if ("error" in result) {
          sendJson(res, 400, { error: result.error, error_description: result.errorDescription }, corsHeaders);
          return;
        }
        appendAuditLog(paths.auditLogPath, {
          transport: "http",
          client: body.client_id || "oauth-client",
          tool: "oauth:refresh",
          outcome: "allowed",
          summary: "Rotated OAuth refresh token",
        });
        sendJson(
          res,
          200,
          {
            access_token: result.accessToken,
            token_type: "Bearer",
            expires_in: result.expiresIn,
            refresh_token: result.refreshToken,
            scope: result.scope,
          },
          corsHeaders
        );
        return;
      }

      sendJson(res, 400, { error: "unsupported_grant_type", error_description: "Use authorization_code or refresh_token." }, corsHeaders);
      return;
    }

    if (pathname !== "/mcp") {
      sendJson(res, 404, { error: "Not found. Use POST /mcp or GET /health." }, corsHeaders);
      return;
    }

    if (method !== "POST") {
      sendJson(res, 405, { error: "Method not allowed. Use POST /mcp." }, corsHeaders);
      return;
    }

    if (!options.ignoreEnabledFlag && !config.enabled) {
      sendJson(
        res,
        503,
        { error: "Local HTTP MCP endpoint is disabled in AI Nexus Settings." },
        corsHeaders
      );
      return;
    }

    if (config.bearerToken.length < MIN_BEARER_TOKEN_LENGTH) {
      appendAuditLog(paths.auditLogPath, {
        transport: "http",
        client: origin || "http-client",
        tool: "http:auth",
        outcome: "denied",
        summary: "Rejected request because Bearer token is missing or too short",
      });
      sendJson(
        res,
        503,
        { error: "Bearer token is not configured (minimum 32 characters)." },
        corsHeaders
      );
      return;
    }

    const authHeader = typeof req.headers.authorization === "string" ? req.headers.authorization : "";
    const provided = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
    const authorized =
      Boolean(provided) &&
      (safeEqual(provided, config.bearerToken) || oauth.verifyAccessToken(provided));

    if (!authorized) {
      appendAuditLog(paths.auditLogPath, {
        transport: "http",
        client: origin || "http-client",
        tool: "http:auth",
        outcome: "denied",
        summary: "Rejected unauthorized HTTP request (invalid or missing Bearer token)",
      });
      sendJson(
        res,
        401,
        { error: "Unauthorized." },
        {
          ...corsHeaders,
          "WWW-Authenticate": `Bearer resource_metadata="${resourceMetadataUrl}"`,
        }
      );
      return;
    }

    const contentType = String(req.headers["content-type"] || "").toLowerCase();
    if (!contentType.includes("application/json")) {
      sendJson(res, 415, { error: "Content-Type must be application/json." }, corsHeaders);
      return;
    }

    let rawBody: string;
    try {
      rawBody = await readBody(req);
    } catch {
      sendJson(res, 413, { error: "Request body exceeds 256 KB limit." }, corsHeaders);
      return;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      sendJson(
        res,
        400,
        {
          jsonrpc: "2.0",
          id: null,
          error: { code: -32700, message: "Parse error: invalid JSON." },
        },
        corsHeaders
      );
      return;
    }

    const ua = typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : "";
    let clientName =
      origin ||
      (ua ? ua.slice(0, 60) : "") ||
      "http-client";

    if (Array.isArray(parsed)) {
      const responses: JsonRpcResponse[] = [];
      for (const item of parsed) {
        if (!item || typeof item !== "object") continue;
        const response = handleJsonRpcMessage(
          item as JsonRpcRequest,
          paths,
          { transport: "http", clientName },
          (name) => {
            clientName = name;
          }
        );
        if (response) responses.push(response);
      }
      if (responses.length === 0) {
        res.writeHead(202, corsHeaders);
        res.end();
        return;
      }
      sendJson(res, 200, responses, corsHeaders);
      return;
    }

    const response = handleJsonRpcMessage(
      parsed as JsonRpcRequest,
      paths,
      { transport: "http", clientName },
      (name) => {
        clientName = name;
      }
    );
    if (!response) {
      res.writeHead(202, corsHeaders);
      res.end();
      return;
    }
    sendJson(res, 200, response, corsHeaders);
  });

  return server;
}

function parseHttpCliFlags(argv: string[]): {
  host?: string;
  port?: number;
  allowRemoteBind: boolean;
  publicUrl?: string;
} {
  const opts: { host?: string; port?: number; allowRemoteBind: boolean; publicUrl?: string } = {
    allowRemoteBind: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === "--host" && next) {
      opts.host = next.trim();
      i += 1;
    } else if (arg === "--port" && next) {
      opts.port = sanitizePort(next);
      i += 1;
    } else if (arg === "--public-url" && next) {
      opts.publicUrl = next.trim();
      i += 1;
    } else if (arg === "--allow-remote-bind") {
      opts.allowRemoteBind = true;
    }
  }
  return opts;
}

function isMainModule(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return import.meta.url === pathToFileURL(fs.realpathSync(entry)).href;
  } catch {
    return import.meta.url === pathToFileURL(entry).href;
  }
}

if (isMainModule()) {
  const argv = process.argv.slice(2);
  const paths = resolveNexusPaths(argv);
  const cli = parseHttpCliFlags(argv);
  const { config, error } = loadHttpConfig(paths.httpConfigPath);

  if (error) {
    process.stderr.write(`[nexus-mcp-http] ${error}\n`);
    process.exit(1);
  }
  if (!config.enabled) {
    process.stderr.write(
      `[nexus-mcp-http] disabled. Enable 'Local HTTP MCP' and generate a Bearer token in AI Nexus Settings first. (${paths.httpConfigPath})\n`
    );
    process.exit(1);
  }
  if (config.bearerToken.length < MIN_BEARER_TOKEN_LENGTH) {
    process.stderr.write(
      `[nexus-mcp-http] missing or short Bearer token (min ${MIN_BEARER_TOKEN_LENGTH} chars). Generate one in AI Nexus Settings.\n`
    );
    process.exit(1);
  }

  const host = cli.host || process.env.AI_NEXUS_MCP_HOST?.trim() || "127.0.0.1";
  if (!LOOPBACK_HOSTS.has(host) && !cli.allowRemoteBind) {
    process.stderr.write(
      `[nexus-mcp-http] refused to bind non-loopback host "${host}". Use 127.0.0.1 with an HTTPS tunnel (Cloudflare Tunnel / ngrok), or pass --allow-remote-bind explicitly.\n`
    );
    process.exit(1);
  }

  const rawPublicUrl = cli.publicUrl || process.env.AI_NEXUS_MCP_PUBLIC_URL?.trim();
  const publicOrigin = sanitizePublicUrl(rawPublicUrl);
  if (rawPublicUrl && !publicOrigin) {
    process.stderr.write(
      `[nexus-mcp-http] invalid --public-url "${rawPublicUrl}". Must be an https:// origin (or http://127.0.0.1 / localhost).\n`
    );
    process.exit(1);
  }

  const port = cli.port || (process.env.AI_NEXUS_MCP_PORT ? sanitizePort(process.env.AI_NEXUS_MCP_PORT) : config.port);
  const server = createMcpHttpServer(paths, {
    allowRemoteBind: cli.allowRemoteBind,
    publicUrl: publicOrigin || undefined,
  });
  server.listen(port, host, () => {
    const modeInfo = publicOrigin ? `oauth-issuer=${publicOrigin}` : "oauth=loopback";
    process.stderr.write(
      `[nexus-mcp-http] listening on http://${host}:${port}/mcp (Bearer + OAuth 2.1 PKCE enabled, ${modeInfo}, db=${paths.dbPath})\n`
    );
  });
}
