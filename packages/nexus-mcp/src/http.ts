#!/usr/bin/env node
import crypto from "node:crypto";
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
import { resolveNexusPaths, type ResolvedNexusPaths } from "./paths.ts";
import { handleJsonRpcMessage, type JsonRpcRequest, type JsonRpcResponse } from "./server.ts";

const MAX_BODY_BYTES = 256 * 1024; // 256 KB
const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1"]);

function isLoopbackHostHeader(hostHeader: string | undefined): boolean {
  if (!hostHeader) return true;
  const trimmed = hostHeader.trim().toLowerCase();
  if (trimmed.startsWith("[::1]")) {
    return trimmed === "[::1]" || /^\[::1\]:\d+$/.test(trimmed);
  }
  const hostname = trimmed.split(":")[0];
  return hostname === "127.0.0.1" || hostname === "localhost";
}

function safeCompareToken(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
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

function readJsonBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let failed = false;

    req.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        failed = true;
        reject(new Error("BODY_TOO_LARGE"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      if (!failed) {
        resolve(Buffer.concat(chunks).toString("utf8"));
      }
    });

    req.on("error", (err) => {
      if (!failed) reject(err);
    });
  });
}

export interface HttpServerOptions {
  host?: string;
  port?: number;
  allowRemoteBind?: boolean;
  ignoreEnabledFlag?: boolean;
}

export function createMcpHttpServer(paths: ResolvedNexusPaths, options: HttpServerOptions = {}) {
  const server = http.createServer(async (req, res) => {
    const method = req.method || "GET";
    const url = (req.url || "/").split("?")[0];
    if (!options.allowRemoteBind && !isLoopbackHostHeader(typeof req.headers.host === "string" ? req.headers.host : undefined)) {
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

    const origin = typeof req.headers.origin === "string" ? req.headers.origin : undefined;

    const { config, error: cfgError } = loadHttpConfig(paths.httpConfigPath);
    if (cfgError) {
      sendJson(res, 500, { error: "HTTP config is invalid." });
      return;
    }

    const corsHeaders: Record<string, string> = {};
    if (origin && isOriginAllowed(origin, config.allowedOrigins)) {
      corsHeaders["Access-Control-Allow-Origin"] = origin;
      corsHeaders["Vary"] = "Origin";
      corsHeaders["Access-Control-Allow-Methods"] = "POST, GET, OPTIONS";
      corsHeaders["Access-Control-Allow-Headers"] = "Authorization, Content-Type";
    }

    if (origin && !isOriginAllowed(origin, config.allowedOrigins)) {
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

    if (method === "GET" && url === "/health") {
      sendJson(
        res,
        200,
        {
          ok: true,
          transport: "http",
          enabled: options.ignoreEnabledFlag ? true : config.enabled,
        },
        corsHeaders
      );
      return;
    }

    if (url !== "/mcp") {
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
    if (!provided || !safeCompareToken(provided, config.bearerToken)) {
      appendAuditLog(paths.auditLogPath, {
        transport: "http",
        client: origin || "http-client",
        tool: "http:auth",
        outcome: "denied",
        summary: "Rejected unauthorized HTTP request (invalid or missing Bearer token)",
      });
      sendJson(res, 401, { error: "Unauthorized." }, corsHeaders);
      return;
    }

    const contentType = String(req.headers["content-type"] || "").toLowerCase();
    if (!contentType.includes("application/json")) {
      sendJson(res, 415, { error: "Content-Type must be application/json." }, corsHeaders);
      return;
    }

    let rawBody: string;
    try {
      rawBody = await readJsonBody(req);
    } catch (err) {
      if (err instanceof Error && err.message === "BODY_TOO_LARGE") {
        sendJson(res, 413, { error: "Payload exceeds 256 KB limit." }, corsHeaders);
        return;
      }
      sendJson(res, 400, { error: "Failed to read request body." }, corsHeaders);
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

    const defaultClient =
      (typeof req.headers["x-mcp-client"] === "string" && req.headers["x-mcp-client"].trim()) ||
      origin ||
      "http-client";

    if (Array.isArray(parsed)) {
      const responses: JsonRpcResponse[] = [];
      let clientLabel = defaultClient;
      for (const item of parsed) {
        const resp = handleJsonRpcMessage(
          item as JsonRpcRequest,
          paths,
          { transport: "http", clientName: clientLabel },
          (name) => {
            clientLabel = name;
          }
        );
        if (resp) responses.push(resp);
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
      { transport: "http", clientName: defaultClient }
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

function parseHttpCliFlags(argv: string[]): HttpServerOptions {
  const opts: HttpServerOptions = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === "--port" && next) {
      opts.port = sanitizePort(next);
      i += 1;
    } else if (arg === "--host" && next) {
      opts.host = next.trim();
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
    process.stderr.write(`[nexus-mcp-http] error: ${error}\n`);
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

  const port = cli.port || (process.env.AI_NEXUS_MCP_PORT ? sanitizePort(process.env.AI_NEXUS_MCP_PORT) : config.port);
  const server = createMcpHttpServer(paths, { allowRemoteBind: cli.allowRemoteBind });
  server.listen(port, host, () => {
    process.stderr.write(
      `[nexus-mcp-http] listening on http://${host}:${port}/mcp (Bearer auth required, db=${paths.dbPath})\n`
    );
  });
}
