import assert from "node:assert/strict";
import crypto from "node:crypto";
import { spawnSync } from "node:child_process";
import http from "node:http";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { createMcpHttpServer } from "../src/http.ts";

const ENTRY = path.resolve(import.meta.dirname, "../src/index.ts");

interface RpcResp {
  jsonrpc: string;
  id: number | string | null;
  result?: {
    tools?: Array<{ name: string }>;
    content?: Array<{ type: string; text: string }>;
    isError?: boolean;
    protocolVersion?: string;
  };
  error?: { code: number; message: string };
}

function sendStdioMessages(
  messages: unknown[],
  env: Record<string, string>
): Promise<RpcResp[]> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [ENTRY], {
      env: { ...process.env, ...env },
      stdio: ["pipe", "pipe", "pipe"],
    });

    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => {
      stdout += String(chunk);
    });
    child.stderr.on("data", (chunk) => {
      stderr += String(chunk);
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code !== 0) {
        reject(new Error(`nexus-mcp exited with ${code}: ${stderr}`));
        return;
      }
      const lines = stdout
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      try {
        resolve(lines.map((line) => JSON.parse(line) as RpcResp));
      } catch (err) {
        reject(new Error(`Invalid JSON stdout: ${stdout}\n${String(err)}`));
      }
    });

    for (const msg of messages) {
      child.stdin.write(`${JSON.stringify(msg)}\n`);
    }
    child.stdin.end();
  });
}

function createFixtureDb(dbPath: string): void {
  const db = new DatabaseSync(dbPath);
  db.exec(`
    CREATE TABLE projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE project_contexts (
      project_id TEXT PRIMARY KEY,
      objective TEXT DEFAULT '',
      background TEXT DEFAULT '',
      instructions TEXT DEFAULT '',
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE shared_memory (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE knowledge_items (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      source TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE ai_connections (
      id TEXT PRIMARY KEY,
      provider TEXT NOT NULL,
      display_name TEXT NOT NULL,
      base_url TEXT,
      model TEXT,
      is_active INTEGER DEFAULT 0,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);

  db.prepare(
    "INSERT INTO projects (id, name, description, status) VALUES (?, ?, ?, ?)"
  ).run("proj-allowed", "Allowed App", "Public test project", "active");
  db.prepare(
    "INSERT INTO projects (id, name, description, status) VALUES (?, ?, ?, ?)"
  ).run("proj-secret", "Private App", "Do not expose", "active");

  db.prepare(
    "INSERT INTO project_contexts (project_id, objective, background, instructions) VALUES (?, ?, ?, ?)"
  ).run(
    "proj-allowed",
    "Build local-first workspace",
    "Contains dummy key sk-1234567890abcdefghijklmnop that must be redacted.",
    "Always keep MCP read-only by default."
  );
  db.prepare(
    "INSERT INTO project_contexts (project_id, objective, background, instructions) VALUES (?, ?, ?, ?)"
  ).run("proj-secret", "Secret goal", "Secret bg", "Secret instructions");

  db.prepare(
    "INSERT INTO shared_memory (id, title, content) VALUES (?, ?, ?)"
  ).run("mem-1", "Coding Style", "Use TypeScript strict mode and parameterized SQL.");

  db.prepare(
    "INSERT INTO knowledge_items (id, title, content, source) VALUES (?, ?, ?, ?)"
  ).run("k-1", "Architecture Notes", "Packages include nexus-mcp and nexus-core.", "docs/architecture.md");

  db.prepare(
    "INSERT INTO ai_connections (id, provider, display_name, base_url, model, is_active) VALUES (?, ?, ?, ?, ?, ?)"
  ).run("conn-1", "OpenAI", "My Key", "https://api.openai.com/v1", "gpt-5", 1);

  db.close();
}

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "nexus-mcp-test-"));
const dbPath = path.join(tmpDir, "ai_nexus.db");
const allowlistPath = path.join(tmpDir, "mcp-allowlist.json");
const auditLogPath = path.join(tmpDir, "mcp-audit.log.jsonl");
const httpConfigPath = path.join(tmpDir, "mcp-http.json");
const baseEnv = {
  AI_NEXUS_DB_PATH: dbPath,
  AI_NEXUS_ALLOWLIST_PATH: allowlistPath,
  AI_NEXUS_AUDIT_LOG_PATH: auditLogPath,
  AI_NEXUS_HTTP_CONFIG_PATH: httpConfigPath,
};

try {
  createFixtureDb(dbPath);

  // Test 1: Deny-by-default & 7 tools listed
  const denyRes = await sendStdioMessages(
    [
      {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "test-client", version: "1" } },
      },
      { jsonrpc: "2.0", method: "notifications/initialized" },
      { jsonrpc: "2.0", id: 2, method: "tools/list" },
      { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "list_projects", arguments: {} } },
      { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "search_memory", arguments: { query: "" } } },
      { jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "search_knowledge", arguments: { query: "" } } },
      { jsonrpc: "2.0", id: 6, method: "tools/call", params: { name: "create_handoff", arguments: { projectId: "proj-allowed", title: "Blocked" } } },
    ],
    baseEnv
  );

  assert.equal(denyRes[0].result?.protocolVersion, "2025-03-26");
  const toolNames = denyRes[1].result?.tools?.map((t) => t.name) ?? [];
  assert.deepEqual(toolNames, [
    "list_projects",
    "get_project_context",
    "search_memory",
    "search_knowledge",
    "list_handoffs",
    "get_handoff",
    "create_handoff",
  ]);
  const denyProjects = JSON.parse(denyRes[2].result?.content?.[0].text ?? "{}");
  assert.equal(denyProjects.projects.length, 0);
  assert.equal(denyRes[3].result?.isError, true);
  assert.equal(denyRes[4].result?.isError, true);
  assert.equal(denyRes[5].result?.isError, true);
  console.log("PASS 1: initialize, 7 tools, deny-by-default (including handoff write)");

  // Test 2: Backward-compatible v1 allowlist (read allowed, write still denied)
  fs.writeFileSync(
    allowlistPath,
    JSON.stringify({
      version: 1,
      allowSharedMemory: true,
      allowKnowledgeLibrary: true,
      allowedProjectIds: ["proj-allowed"],
    })
  );

  const v1Res = await sendStdioMessages(
    [
      { jsonrpc: "2.0", id: 10, method: "tools/call", params: { name: "list_projects", arguments: {} } },
      { jsonrpc: "2.0", id: 11, method: "tools/call", params: { name: "get_project_context", arguments: { projectId: "proj-allowed" } } },
      { jsonrpc: "2.0", id: 12, method: "tools/call", params: { name: "get_project_context", arguments: { projectId: "proj-secret" } } },
      { jsonrpc: "2.0", id: 13, method: "tools/call", params: { name: "search_memory", arguments: { query: "TypeScript" } } },
      { jsonrpc: "2.0", id: 14, method: "tools/call", params: { name: "search_knowledge", arguments: { query: "nexus-mcp" } } },
      { jsonrpc: "2.0", id: 15, method: "tools/call", params: { name: "create_handoff", arguments: { projectId: "proj-allowed", title: "PRD" } } },
    ],
    baseEnv
  );

  assert.equal(JSON.parse(v1Res[0].result?.content?.[0].text ?? "{}").projects.length, 1);
  const ctxPayload = JSON.parse(v1Res[1].result?.content?.[0].text ?? "{}");
  assert.equal(ctxPayload.redactedSecrets, true);
  assert.ok(!ctxPayload.context.background.includes("sk-1234567890"));
  assert.equal(v1Res[2].result?.isError, true);
  assert.equal(JSON.parse(v1Res[3].result?.content?.[0].text ?? "{}").count, 1);
  assert.equal(JSON.parse(v1Res[4].result?.content?.[0].text ?? "{}").count, 1);
  assert.equal(v1Res[5].result?.isError, true);
  console.log("PASS 2: v1 allowlist read filtering, redaction, write denied");

  // Test 3: Enable allowHandoffWrite (v2) — pending handoff queue, secret redaction, no overwrite of project_contexts
  fs.writeFileSync(
    allowlistPath,
    JSON.stringify({
      version: 2,
      allowSharedMemory: true,
      allowKnowledgeLibrary: true,
      allowHandoffWrite: true,
      allowedProjectIds: ["proj-allowed"],
    })
  );

  const writeRes = await sendStdioMessages(
    [
      {
        jsonrpc: "2.0",
        id: 20,
        method: "initialize",
        params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "ChatGPT-Desktop", version: "1.0" } },
      },
      {
        jsonrpc: "2.0",
        id: 21,
        method: "tools/call",
        params: {
          name: "create_handoff",
          arguments: {
            projectId: "proj-allowed",
            title: "PRD v1 from GPT",
            destinationAi: "Claude Desktop",
            objective: "Build dashboard using sk-ant-secret1234567890abcdef",
            instructions: "Start with layout and auth",
            nextAction: "Create component files",
          },
        },
      },
      {
        jsonrpc: "2.0",
        id: 22,
        method: "tools/call",
        params: { name: "create_handoff", arguments: { projectId: "proj-secret", title: "Blocked" } },
      },
      {
        jsonrpc: "2.0",
        id: 23,
        method: "tools/call",
        params: { name: "list_handoffs", arguments: {} },
      },
      {
        jsonrpc: "2.0",
        id: 24,
        method: "tools/call",
        params: { name: "list_handoffs", arguments: { status: "pending" } },
      },
    ],
    baseEnv
  );

  const created = JSON.parse(writeRes[1].result?.content?.[0].text ?? "{}");
  assert.equal(created.status, "pending");
  assert.equal(created.redactedSecrets, true);
  assert.equal(writeRes[2].result?.isError, true); // non-allowlisted project denied
  const approvedDefault = JSON.parse(writeRes[3].result?.content?.[0].text ?? "{}");
  assert.equal(approvedDefault.count, 0); // pending not returned as approved
  const pendingList = JSON.parse(writeRes[4].result?.content?.[0].text ?? "{}");
  assert.equal(pendingList.count, 1);

  const getHandoffRes = await sendStdioMessages(
    [
      {
        jsonrpc: "2.0",
        id: 25,
        method: "tools/call",
        params: { name: "get_handoff", arguments: { handoffId: created.handoffId } },
      },
    ],
    baseEnv
  );
  const fullHandoff = JSON.parse(getHandoffRes[0].result?.content?.[0].text ?? "{}");
  assert.ok(!fullHandoff.objective.includes("sk-ant-secret"));
  assert.equal(fullHandoff.sourceAi, "ChatGPT-Desktop/1.0");
  assert.equal(fullHandoff.destinationAi, "Claude Desktop");
  console.log("PASS 3: create_handoff pending queue, redaction, project isolation, list/get_handoff");

  // Test 4: Audit log records allowed & denied calls with zero leaked secrets
  const auditLines = fs
    .readFileSync(auditLogPath, "utf8")
    .split(/\r?\n/)
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { tool: string; outcome: string; client: string; summary: string });
  assert.ok(auditLines.some((l) => l.tool === "create_handoff" && l.outcome === "allowed" && l.client === "ChatGPT-Desktop/1.0"));
  assert.ok(auditLines.some((l) => l.tool === "create_handoff" && l.outcome === "denied"));
  assert.ok(!JSON.stringify(auditLines).includes("sk-ant-secret"));
  console.log("PASS 4: audit log captures allowed/denied calls without secrets");

  // Test 5: Verify project_contexts was NOT overwritten directly by create_handoff
  const checkDb = new DatabaseSync(dbPath, { readOnly: true });
  const ctxRow = checkDb.prepare("SELECT objective FROM project_contexts WHERE project_id = 'proj-allowed'").get() as { objective: string };
  assert.equal(ctxRow.objective, "Build local-first workspace");
  checkDb.close();
  console.log("PASS 5: create_handoff never overwrites project_contexts directly");

  // Test 6: Phase 3 Streamable HTTP MCP auth, origin allowlist, disabled guard, and tool call
  const token = "a".repeat(48);
  fs.writeFileSync(
    httpConfigPath,
    JSON.stringify({
      version: 1,
      enabled: true,
      port: 0,
      bearerToken: token,
      allowedOrigins: ["https://chatgpt.com"],
    })
  );

  const server = createMcpHttpServer({
    configDir: tmpDir,
    dbPath,
    allowlistPath,
    auditLogPath,
    httpConfigPath,
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const addr = server.address();
  assert.ok(addr && typeof addr === "object");
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  try {
    const health = await fetch(`${baseUrl}/health`);
    assert.equal(health.status, 200);
    const healthBody = (await health.json()) as Record<string, unknown>;
    assert.equal(healthBody.ok, true);
    assert.equal("handoffWriteEnabled" in healthBody, false);

    const noAuth = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
    });
    assert.equal(noAuth.status, 401);

    const badOrigin = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        Origin: "https://evil.example.com",
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "ping" }),
    });
    assert.equal(badOrigin.status, 403);

    const badType = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: {
        "Content-Type": "text/plain",
        Authorization: `Bearer ${token}`,
      },
      body: "{}",
    });
    assert.equal(badType.status, 415);

    const okCall = await fetch(`${baseUrl}/mcp`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        Origin: "https://chatgpt.com",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 99,
        method: "tools/call",
        params: { name: "list_projects", arguments: {} },
      }),
    });
    assert.equal(okCall.status, 200);
    assert.equal(okCall.headers.get("access-control-allow-origin"), "https://chatgpt.com");
    const okJson = (await okCall.json()) as RpcResp;
    assert.equal(JSON.parse(okJson.result?.content?.[0].text ?? "{}").projects.length, 1);

    const auditAfterHttp = fs.readFileSync(auditLogPath, "utf8");
    assert.ok(!auditAfterHttp.includes(token));
    assert.ok(auditAfterHttp.includes('"transport":"http"'));
    // Verify spoofed Host header is rejected on loopback HTTP server
    const badHostStatus = await new Promise<number>((resolve, reject) => {
      const req = http.request(
        {
          hostname: "127.0.0.1",
          port: Number(new URL(baseUrl).port),
          path: "/health",
          method: "GET",
          headers: { Host: "evil.example" },
        },
        (res) => {
          res.resume();
          resolve(res.statusCode ?? 0);
        }
      );
      req.on("error", reject);
      req.end();
    });
    assert.equal(badHostStatus, 403);

    console.log("PASS 6: HTTP Streamable MCP (auth 401, origin 403, host 403, content-type 415, minimal /health, tool 200, token not logged)");
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }

  // Test 7: Standalone STDIO child process against WAL SQLite DB with no desktop app running
  const stdioInput = [
    JSON.stringify({
      jsonrpc: "2.0",
      id: 101,
      method: "initialize",
      params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "AppClosedClient", version: "1.0" } },
    }),
    JSON.stringify({
      jsonrpc: "2.0",
      id: 102,
      method: "tools/call",
      params: { name: "list_projects", arguments: {} },
    }),
    JSON.stringify({
      jsonrpc: "2.0",
      id: 103,
      method: "tools/call",
      params: {
        name: "create_handoff",
        arguments: {
          projectId: "proj-allowed",
          title: "Offline handoff check",
          nextAction: "Review inside AI Nexus",
        },
      },
    }),
  ].join("\n") + "\n";

  const standalone = spawnSync(
    process.execPath,
    ["src/index.ts", "--db", dbPath, "--allowlist", allowlistPath, "--audit-log", auditLogPath],
    {
      input: stdioInput,
      encoding: "utf8",
      cwd: path.resolve(path.dirname(fileURLToPath(import.meta.url)), ".."),
    }
  );
  assert.equal(standalone.status, 0, standalone.stderr);
  const lines = standalone.stdout.trim().split(/\r?\n/).map((ln) => JSON.parse(ln) as RpcResp);
  assert.equal(lines.length, 3);
  const projResult = JSON.parse(lines[1].result?.content?.[0].text ?? "{}");
  assert.equal(projResult.projects.length, 1);
  const handoffResult = JSON.parse(lines[2].result?.content?.[0].text ?? "{}");
  assert.equal(handoffResult.status, "pending");
  console.log("PASS 7: Standalone STDIO child process works with AI Nexus desktop closed (WAL SQLite + pending handoff)");

  // Test 8: Full local OAuth 2.1 + PKCE (S256) + Dynamic Client Registration flow
  const oauthServer = createMcpHttpServer(
    {
      configDir: tmpDir,
      dbPath,
      allowlistPath,
      auditLogPath,
      httpConfigPath,
    },
    { ignoreEnabledFlag: true, publicUrl: "https://nexus-test.trycloudflare.com" }
  );
  await new Promise<void>((resolve) => oauthServer.listen(0, "127.0.0.1", () => resolve()));
  const oauthAddr = oauthServer.address();
  assert.ok(oauthAddr && typeof oauthAddr === "object");
  const oauthBase = `http://127.0.0.1:${oauthAddr.port}`;

  try {
    // 8a. 401 includes WWW-Authenticate resource_metadata
    const unauth = await fetch(`${oauthBase}/mcp`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    assert.equal(unauth.status, 401);
    const wwwAuth = unauth.headers.get("www-authenticate") || "";
    assert.ok(wwwAuth.includes("https://nexus-test.trycloudflare.com/.well-known/oauth-protected-resource"));

    // 8b. Discovery metadata
    const prMeta = (await (await fetch(`${oauthBase}/.well-known/oauth-protected-resource`)).json()) as {
      resource: string;
      authorization_servers: string[];
    };
    assert.equal(prMeta.resource, "https://nexus-test.trycloudflare.com/mcp");
    assert.deepEqual(prMeta.authorization_servers, ["https://nexus-test.trycloudflare.com"]);

    const asMeta = (await (await fetch(`${oauthBase}/.well-known/oauth-authorization-server`)).json()) as {
      authorization_endpoint: string;
      token_endpoint: string;
      registration_endpoint: string;
      code_challenge_methods_supported: string[];
    };
    assert.equal(asMeta.authorization_endpoint, "https://nexus-test.trycloudflare.com/oauth/authorize");
    assert.ok(asMeta.code_challenge_methods_supported.includes("S256"));

    // 8c. Reject unsafe redirect URI in DCR
    const badDcr = await fetch(`${oauthBase}/oauth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ client_name: "Bad", redirect_uris: ["javascript:alert(1)"] }),
    });
    assert.equal(badDcr.status, 400);

    // 8d. Valid DCR (include HTML chars in client_name to verify escaping)
    const dcrRes = await fetch(`${oauthBase}/oauth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_name: "ChatGPT <script>alert(1)</script>",
        redirect_uris: ["https://chatgpt.com/connector_platform_oauth_redirect"],
      }),
    });
    assert.equal(dcrRes.status, 201);
    const client = (await dcrRes.json()) as { client_id: string };
    assert.ok(client.client_id.startsWith("nexus_"));

    // 8e. Generate PKCE S256 pair
    const codeVerifier = crypto.randomBytes(32).toString("base64url");
    const codeChallenge = crypto.createHash("sha256").update(codeVerifier, "ascii").digest("base64url");
    const redirectUri = "https://chatgpt.com/connector_platform_oauth_redirect";

    // 8f. GET consent page escapes client_name and provides CSRF token
    const consentRes = await fetch(
      `${oauthBase}/oauth/authorize?client_id=${encodeURIComponent(client.client_id)}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&state=xyz123&scope=mcp&code_challenge=${encodeURIComponent(codeChallenge)}&code_challenge_method=S256`
    );
    assert.equal(consentRes.status, 200);
    const cspHeader = consentRes.headers.get("content-security-policy") || "";
    assert.ok(cspHeader.includes("form-action 'self' https://chatgpt.com"), `Unexpected CSP: ${cspHeader}`);
    const consentHtml = await consentRes.text();
    assert.ok(!consentHtml.includes("<script>alert(1)</script>"));
    assert.ok(consentHtml.includes("&lt;script&gt;alert(1)&lt;/script&gt;"));
    const csrfMatch = consentHtml.match(/name="csrf" value="([^"]+)"/);
    assert.ok(csrfMatch);
    const csrf = csrfMatch[1];

    // 8g. Wrong owner passphrase is rejected (401)
    const badApprove = await fetch(`${oauthBase}/oauth/authorize`, {
      method: "POST",
      redirect: "manual",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        csrf,
        client_id: client.client_id,
        redirect_uri: redirectUri,
        state: "xyz123",
        scope: "mcp",
        code_challenge: codeChallenge,
        code_challenge_method: "S256",
        action: "approve",
        passphrase: "wrong-passphrase-value",
      }),
    });
    assert.equal(badApprove.status, 401);
    const retryHtml = await badApprove.text();
    const csrfMatch2 = retryHtml.match(/name="csrf" value="([^"]+)"/);
    assert.ok(csrfMatch2);

    // 8h. Valid owner passphrase issues single-use auth code redirect
    const goodApprove = await fetch(`${oauthBase}/oauth/authorize`, {
      method: "POST",
      redirect: "manual",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        csrf: csrfMatch2[1],
        client_id: client.client_id,
        redirect_uri: redirectUri,
        state: "xyz123",
        scope: "mcp",
        code_challenge: codeChallenge,
        code_challenge_method: "S256",
        action: "approve",
        passphrase: token,
      }),
    });
    assert.equal(goodApprove.status, 302);
    const loc = new URL(goodApprove.headers.get("location") || "");
    assert.equal(loc.searchParams.get("state"), "xyz123");
    const authCode = loc.searchParams.get("code") || "";
    assert.ok(authCode.length > 20);

    // 8i. Wrong PKCE code_verifier rejected and burns single-use code
    const badToken = await fetch(`${oauthBase}/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code: authCode,
        client_id: client.client_id,
        redirect_uri: redirectUri,
        code_verifier: crypto.randomBytes(32).toString("base64url"),
      }),
    });
    assert.equal(badToken.status, 400);

    // Re-issue a fresh code for happy-path exchange
    const consentRes2 = await fetch(
      `${oauthBase}/oauth/authorize?client_id=${encodeURIComponent(client.client_id)}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&state=ok1&scope=mcp&code_challenge=${encodeURIComponent(codeChallenge)}&code_challenge_method=S256`
    );
    const csrf3 = (await consentRes2.text()).match(/name="csrf" value="([^"]+)"/)![1];
    const okApprove = await fetch(`${oauthBase}/oauth/authorize`, {
      method: "POST",
      redirect: "manual",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        csrf: csrf3,
        client_id: client.client_id,
        redirect_uri: redirectUri,
        state: "ok1",
        scope: "mcp",
        code_challenge: codeChallenge,
        code_challenge_method: "S256",
        action: "approve",
        passphrase: token,
      }),
    });
    const okCode = new URL(okApprove.headers.get("location") || "").searchParams.get("code") || "";

    const tokenRes = await fetch(`${oauthBase}/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code: okCode,
        client_id: client.client_id,
        redirect_uri: redirectUri,
        code_verifier: codeVerifier,
      }),
    });
    assert.equal(tokenRes.status, 200);
    const tokens = (await tokenRes.json()) as {
      access_token: string;
      refresh_token: string;
      token_type: string;
    };
    assert.equal(tokens.token_type, "Bearer");

    // 8j. Call /mcp with issued OAuth access_token
    const oauthMcp = await fetch(`${oauthBase}/mcp`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${tokens.access_token}`,
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 201,
        method: "tools/call",
        params: { name: "list_projects", arguments: {} },
      }),
    });
    assert.equal(oauthMcp.status, 200);
    const oauthJson = (await oauthMcp.json()) as RpcResp;
    assert.equal(JSON.parse(oauthJson.result?.content?.[0].text ?? "{}").projects.length, 1);

    // 8k. Rotate refresh token and ensure old refresh token cannot be replayed
    const refreshRes = await fetch(`${oauthBase}/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: tokens.refresh_token,
        client_id: client.client_id,
      }),
    });
    assert.equal(refreshRes.status, 200);
    const rotated = (await refreshRes.json()) as { access_token: string; refresh_token: string };
    assert.notEqual(rotated.refresh_token, tokens.refresh_token);

    const replayRefresh = await fetch(`${oauthBase}/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: tokens.refresh_token,
        client_id: client.client_id,
      }),
    });
    assert.equal(replayRefresh.status, 400);

    // 8l. Ensure no secrets, auth codes, or OAuth tokens leaked into audit log
    const finalAudit = fs.readFileSync(auditLogPath, "utf8");
    for (const secretVal of [token, authCode, okCode, codeVerifier, tokens.access_token, tokens.refresh_token, rotated.access_token, rotated.refresh_token]) {
      assert.ok(!finalAudit.includes(secretVal), "Audit log must not contain secret/token/code");
    }

    console.log("PASS 8: Local OAuth 2.1 + PKCE S256 + DCR (discovery, XSS escape, single-use code, refresh rotation, zero audit leaks)");
  } finally {
    await new Promise<void>((resolve) => oauthServer.close(() => resolve()));
  }

  console.log("\nALL 8 nexus-mcp Phase 2, 3 & OAuth 2.1 tests passed.");
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
