#!/usr/bin/env node
import readline from "node:readline";
import { resolveNexusPaths } from "./paths.ts";
import { handleJsonRpcMessage } from "./server.ts";

const paths = resolveNexusPaths();
let clientName = "stdio-client";

const rl = readline.createInterface({
  input: process.stdin,
  crlfDelay: Infinity,
});

function writeMessage(payload: unknown): void {
  process.stdout.write(`${JSON.stringify(payload)}\n`);
}

rl.on("line", (line) => {
  const trimmed = line.trim();
  if (!trimmed) return;

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    writeMessage({
      jsonrpc: "2.0",
      id: null,
      error: { code: -32700, message: "Parse error: invalid JSON." },
    });
    return;
  }

  const response = handleJsonRpcMessage(
    parsed as Record<string, unknown>,
    paths,
    { transport: "stdio", clientName },
    (name) => {
      clientName = name;
    }
  );
  if (response) {
    writeMessage(response);
  }
});

rl.on("error", (err) => {
  process.stderr.write(`[nexus-mcp] stdin error: ${err.message}\n`);
});

process.stderr.write(
  `[nexus-mcp] ready (STDIO). db=${paths.dbPath} allowlist=${paths.allowlistPath} audit=${paths.auditLogPath}\n`
);
