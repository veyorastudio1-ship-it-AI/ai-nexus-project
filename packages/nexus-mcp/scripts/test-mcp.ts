import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), "nexus-mcp-test-"));
const dbPath = path.join(tempDir, "ai_nexus.db");
const allowlistPath = path.join(tempDir, "mcp-allowlist.json");
const entryPath = path.resolve(import.meta.dirname, "../src/index.ts");

function seedDatabase() {
  const db = new DatabaseSync(dbPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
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
  `);

  db.prepare(
    "INSERT INTO projects (id, name, description, status) VALUES (?, ?, ?, ?)"
  ).run("proj-allowed", "Public Alpha", "Allowed project", "active");
  db.prepare(
    "INSERT INTO projects (id, name, description, status) VALUES (?, ?, ?, ?)"
  ).run("proj-private", "Secret Project", "Must never leak", "active");

  db.prepare(
    "INSERT INTO project_contexts (project_id, objective, background, instructions) VALUES (?, ?, ?, ?)"
  ).run(
    "proj-allowed",
    "Ship read-only MCP",
    "Local-first desktop app",
    "Never expose secrets"
  );
  db.prepare(
    "INSERT INTO project_contexts (project_id, objective, background, instructions) VALUES (?, ?, ?, ?)"
  ).run("proj-private", "TOP SECRET", "PRIVATE", "PRIVATE");

  db.prepare(
    "INSERT INTO shared_memory (id, title, content) VALUES (?, ?, ?)"
  ).run(
    "mem-1",
    "Language pref",
    "User prefers Indonesian. Accidental token sk-1234567890abcdefghijklmnop"
  );
  db.prepare(
    "INSERT INTO knowledge_items (id, title, content, source) VALUES (?, ?, ?, ?)"
  ).run(
    "know-1",
    "Tauri Note",
    "Store secrets in OS credential store, not SQLite.",
    "docs/security-baseline.md"
  );
  db.prepare(
    "INSERT INTO ai_connections (id, provider, display_name, base_url, model, is_active) VALUES (?, ?, ?, ?, ?, 1)"
  ).run("conn-1", "OpenAI", "Hidden Conn", "https://api.openai.com/v1", "gpt-4o-mini");

  db.close();
}

function sendRequests(messages: unknown[]): Promise<Record<string, unknown>[]> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [entryPath], {
      env: {
        ...process.env,
        AI_NEXUS_DB_PATH: dbPath,
        AI_NEXUS_ALLOWLIST_PATH: allowlistPath,
      },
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
        reject(new Error(`MCP exited with code ${code}: ${stderr}`));
        return;
      }
      const lines = stdout
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean);
      resolve(lines.map((line) => JSON.parse(line) as Record<string, unknown>));
    });

    for (const msg of messages) {
      child.stdin.write(`${JSON.stringify(msg)}\n`);
    }
    child.stdin.end();
  });
}

async function run() {
  seedDatabase();

  // 1. Deny-by-default when allowlist file is missing
  const deniedResponses = await sendRequests([
    {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2025-03-26", capabilities: {}, clientInfo: { name: "test", version: "1" } },
    },
    { jsonrpc: "2.0", method: "notifications/initialized" },
    { jsonrpc: "2.0", id: 2, method: "tools/list" },
    { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: "list_projects", arguments: {} } },
    { jsonrpc: "2.0", id: 4, method: "tools/call", params: { name: "search_memory", arguments: { query: "" } } },
    { jsonrpc: "2.0", id: 5, method: "tools/call", params: { name: "search_knowledge", arguments: { query: "" } } },
  ]);

  assert.equal(deniedResponses.length, 5, "notification must not return a response");
  const initRes = deniedResponses[0].result as { protocolVersion: string };
  assert.equal(initRes.protocolVersion, "2025-03-26");

  const toolsRes = deniedResponses[1].result as { tools: Array<{ name: string }> };
  assert.deepEqual(
    toolsRes.tools.map((t) => t.name),
    ["list_projects", "get_project_context", "search_memory", "search_knowledge"]
  );

  const emptyProjects = JSON.parse(
    ((deniedResponses[2].result as { content: Array<{ text: string }> }).content[0]).text
  );
  assert.equal(emptyProjects.projects.length, 0);
  assert.equal((deniedResponses[3].result as { isError: boolean }).isError, true);
  assert.equal((deniedResponses[4].result as { isError: boolean }).isError, true);
  console.log("PASS 1: initialize, tools/list (4 read-only tools), deny-by-default");

  // 2. Allowlist grants only selected project, memory, knowledge
  fs.writeFileSync(
    allowlistPath,
    JSON.stringify({
      version: 1,
      allowSharedMemory: true,
      allowKnowledgeLibrary: true,
      allowedProjectIds: ["proj-allowed"],
    })
  );

  const allowedResponses = await sendRequests([
    { jsonrpc: "2.0", id: 10, method: "tools/call", params: { name: "list_projects", arguments: {} } },
    { jsonrpc: "2.0", id: 11, method: "tools/call", params: { name: "get_project_context", arguments: { projectId: "proj-allowed" } } },
    { jsonrpc: "2.0", id: 12, method: "tools/call", params: { name: "get_project_context", arguments: { projectId: "proj-private" } } },
    { jsonrpc: "2.0", id: 13, method: "tools/call", params: { name: "search_memory", arguments: { query: "Indonesian", limit: 5 } } },
    { jsonrpc: "2.0", id: 14, method: "tools/call", params: { name: "search_memory", arguments: { query: "' OR 1=1 --" } } },
    { jsonrpc: "2.0", id: 15, method: "tools/call", params: { name: "search_knowledge", arguments: { query: "Tauri" } } },
    { jsonrpc: "2.0", id: 16, method: "tools/call", params: { name: "delete_project", arguments: { projectId: "proj-allowed" } } },
  ]);

  const listPayload = JSON.parse(
    ((allowedResponses[0].result as { content: Array<{ text: string }> }).content[0]).text
  );
  assert.equal(listPayload.projects.length, 1);
  assert.equal(listPayload.projects[0].id, "proj-allowed");
  console.log("PASS 2: allowlist filters list_projects");

  const ctxPayload = JSON.parse(
    ((allowedResponses[1].result as { content: Array<{ text: string }> }).content[0]).text
  );
  assert.equal(ctxPayload.context.objective, "Ship read-only MCP");
  assert.equal((allowedResponses[2].result as { isError: boolean }).isError, true);
  console.log("PASS 3: get_project_context enforces allowlist strictly");

  const memPayload = JSON.parse(
    ((allowedResponses[3].result as { content: Array<{ text: string }> }).content[0]).text
  );
  assert.equal(memPayload.count, 1);
  assert.equal(memPayload.redactedSecrets, true);
  assert.ok(!memPayload.items[0].content.includes("sk-1234567890"));
  assert.ok(memPayload.items[0].content.includes("[REDACTED_TOKEN]"));

  const sqliPayload = JSON.parse(
    ((allowedResponses[4].result as { content: Array<{ text: string }> }).content[0]).text
  );
  assert.equal(sqliPayload.count, 0);
  console.log("PASS 4: search_memory redacts tokens and resists SQL injection");

  const knowPayload = JSON.parse(
    ((allowedResponses[5].result as { content: Array<{ text: string }> }).content[0]).text
  );
  assert.equal(knowPayload.count, 1);
  assert.equal(knowPayload.items[0].source, "docs/security-baseline.md");
  assert.ok(allowedResponses[6].error, "unknown/write tool must return JSON-RPC error");
  console.log("PASS 5: search_knowledge works and unknown write tool is rejected");

  // 3. Corrupted allowlist fails closed
  fs.writeFileSync(allowlistPath, "{ not valid json");
  const corruptRes = await sendRequests([
    { jsonrpc: "2.0", id: 20, method: "tools/call", params: { name: "list_projects", arguments: {} } },
  ]);
  assert.equal((corruptRes[0].result as { isError: boolean }).isError, true);
  console.log("PASS 6: malformed allowlist fails closed");

  console.log("6/6 nexus-mcp tests passed.");
}

run()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => {
    fs.rmSync(tempDir, { recursive: true, force: true });
  });
