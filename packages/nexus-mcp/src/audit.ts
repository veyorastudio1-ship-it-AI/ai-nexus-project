import fs from "node:fs";
import path from "node:path";
import { redactPotentialSecrets, truncateText } from "./redact.ts";

export type AuditOutcome = "allowed" | "denied" | "error";

export interface McpAuditEntry {
  timestamp: string;
  transport: "stdio" | "http";
  client: string;
  tool: string;
  outcome: AuditOutcome;
  projectId?: string;
  summary: string;
}

const MAX_AUDIT_BYTES = 2 * 1024 * 1024; // 2 MB
const KEEP_LAST_LINES = 500;

function sanitizeField(value: string | undefined, maxChars: number): string {
  if (!value) return "";
  const redacted = redactPotentialSecrets(value).text;
  return truncateText(redacted.replace(/[\r\n]+/g, " ").trim(), maxChars).text;
}

function rotateIfOversized(auditLogPath: string): void {
  try {
    const stat = fs.statSync(auditLogPath);
    if (stat.size <= MAX_AUDIT_BYTES) return;
    const content = fs.readFileSync(auditLogPath, "utf8");
    const lines = content.split(/\r?\n/).filter((line) => line.trim().length > 0);
    const trimmed = lines.slice(-KEEP_LAST_LINES).join("\n") + "\n";
    fs.writeFileSync(auditLogPath, trimmed, "utf8");
  } catch {
    // Best-effort log rotation; never fail the tool call because of rotation.
  }
}

export function appendAuditLog(auditLogPath: string, entry: Omit<McpAuditEntry, "timestamp">): void {
  try {
    const dir = path.dirname(auditLogPath);
    fs.mkdirSync(dir, { recursive: true });
    rotateIfOversized(auditLogPath);

    const safeEntry: McpAuditEntry = {
      timestamp: new Date().toISOString(),
      transport: entry.transport,
      client: sanitizeField(entry.client, 80) || "unknown",
      tool: sanitizeField(entry.tool, 60) || "unknown",
      outcome: entry.outcome,
      ...(entry.projectId ? { projectId: sanitizeField(entry.projectId, 100) } : {}),
      summary: sanitizeField(entry.summary, 280),
    };

    fs.appendFileSync(auditLogPath, `${JSON.stringify(safeEntry)}\n`, "utf8");
  } catch {
    // Audit logging must not crash STDIO framing or expose internal stack traces.
  }
}
