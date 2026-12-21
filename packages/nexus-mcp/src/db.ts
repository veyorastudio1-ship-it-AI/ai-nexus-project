import crypto from "node:crypto";
import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { loadAllowlist } from "./allowlist.ts";
import { redactPotentialSecrets, truncateText } from "./redact.ts";

export const MAX_SEARCH_LIMIT = 20;
export const DEFAULT_SEARCH_LIMIT = 10;
export const MAX_ITEM_CHARS = 1500;
export const MAX_CONTEXT_SECTION_CHARS = 4000;
export const MAX_HANDOFF_FIELD_CHARS = 4000;
export const MAX_TOTAL_CHARS = 12000;

export type HandoffStatus = "pending" | "approved" | "rejected";

export class NexusMcpError extends Error {
  readonly denied: boolean;

  constructor(message: string, denied = false) {
    super(message);
    this.name = "NexusMcpError";
    this.denied = denied;
  }
}

function clampLimit(raw: unknown): number {
  if (typeof raw !== "number" || !Number.isFinite(raw)) {
    return DEFAULT_SEARCH_LIMIT;
  }
  return Math.max(1, Math.min(MAX_SEARCH_LIMIT, Math.floor(raw)));
}

function sanitizeText(raw: string | null | undefined, maxChars: number): {
  text: string;
  truncated: boolean;
  redacted: boolean;
} {
  const safe = typeof raw === "string" ? raw : "";
  const red = redactPotentialSecrets(safe);
  const tr = truncateText(red.text, maxChars);
  return { text: tr.text, truncated: tr.truncated, redacted: red.redacted };
}

function ensureDbExists(dbPath: string): void {
  if (!fs.existsSync(dbPath)) {
    throw new NexusMcpError(
      `AI Nexus database not found at "${dbPath}". Open AI Nexus desktop at least once or set AI_NEXUS_DB_PATH.`
    );
  }
}

function withReadOnlyDb<T>(dbPath: string, fn: (db: DatabaseSync) => T): T {
  ensureDbExists(dbPath);
  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    db.exec("PRAGMA busy_timeout = 5000;");
    db.exec("PRAGMA query_only = ON;");
    return fn(db);
  } finally {
    db.close();
  }
}

function withHandoffWriteDb<T>(dbPath: string, fn: (db: DatabaseSync) => T): T {
  ensureDbExists(dbPath);
  const db = new DatabaseSync(dbPath, { readOnly: false });
  try {
    db.exec("PRAGMA busy_timeout = 5000;");
    db.exec("PRAGMA foreign_keys = ON;");
    db.exec(`
      CREATE TABLE IF NOT EXISTS mcp_handoffs (
        id TEXT PRIMARY KEY,
        project_id TEXT NOT NULL,
        source_ai TEXT NOT NULL DEFAULT '',
        destination_ai TEXT NOT NULL DEFAULT '',
        title TEXT NOT NULL,
        objective TEXT NOT NULL DEFAULT '',
        context TEXT NOT NULL DEFAULT '',
        instructions TEXT NOT NULL DEFAULT '',
        constraints TEXT NOT NULL DEFAULT '',
        progress TEXT NOT NULL DEFAULT '',
        next_action TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'pending',
        created_at TEXT DEFAULT CURRENT_TIMESTAMP,
        reviewed_at TEXT
      );
    `);
    return fn(db);
  } finally {
    db.close();
  }
}

function hasTable(db: DatabaseSync, tableName: string): boolean {
  const row = db
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?")
    .get(tableName) as { name: string } | undefined;
  return Boolean(row?.name);
}

export function listProjects(dbPath: string, allowlistPath: string) {
  const { allowlist, configured, error } = loadAllowlist(allowlistPath);
  if (error) {
    throw new NexusMcpError(error, true);
  }

  if (allowlist.allowedProjectIds.length === 0) {
    return {
      projects: [],
      note: configured
        ? "No projects are currently allowed in mcp-allowlist.json."
        : `Allowlist file not found at "${allowlistPath}". Access is denied by default until you allow projects in AI Nexus Settings.`,
    };
  }

  return withReadOnlyDb(dbPath, (db) => {
    const placeholders = allowlist.allowedProjectIds.map(() => "?").join(", ");
    const stmt = db.prepare(
      `SELECT id, name, description, status, created_at, updated_at
       FROM projects
       WHERE id IN (${placeholders})
       ORDER BY updated_at DESC`
    );
    const rows = stmt.all(...allowlist.allowedProjectIds) as Array<{
      id: string;
      name: string;
      description: string | null;
      status: string;
      created_at: string;
      updated_at: string;
    }>;

    return {
      projects: rows.map((row) => ({
        id: row.id,
        name: sanitizeText(row.name, 200).text,
        description: sanitizeText(row.description, 400).text,
        status: row.status,
        created_at: row.created_at,
        updated_at: row.updated_at,
      })),
    };
  });
}

export function getProjectContext(
  dbPath: string,
  allowlistPath: string,
  projectId: unknown
) {
  if (typeof projectId !== "string" || !projectId.trim()) {
    throw new NexusMcpError("Parameter 'projectId' must be a non-empty string.");
  }

  const cleanId = projectId.trim();
  const { allowlist, error } = loadAllowlist(allowlistPath);
  if (error) {
    throw new NexusMcpError(error, true);
  }

  if (!allowlist.allowedProjectIds.includes(cleanId)) {
    throw new NexusMcpError(
      `Access denied: project "${cleanId}" is not in the MCP allowlist.`,
      true
    );
  }

  return withReadOnlyDb(dbPath, (db) => {
    const project = db
      .prepare(
        "SELECT id, name, description, status, created_at, updated_at FROM projects WHERE id = ?"
      )
      .get(cleanId) as
      | {
          id: string;
          name: string;
          description: string | null;
          status: string;
          created_at: string;
          updated_at: string;
        }
      | undefined;

    if (!project) {
      throw new NexusMcpError(`Project "${cleanId}" was not found.`);
    }

    const context = db
      .prepare(
        "SELECT objective, background, instructions, updated_at FROM project_contexts WHERE project_id = ?"
      )
      .get(cleanId) as
      | {
          objective: string | null;
          background: string | null;
          instructions: string | null;
          updated_at: string;
        }
      | undefined;

    const obj = sanitizeText(context?.objective, MAX_CONTEXT_SECTION_CHARS);
    const bg = sanitizeText(context?.background, MAX_CONTEXT_SECTION_CHARS);
    const inst = sanitizeText(context?.instructions, MAX_CONTEXT_SECTION_CHARS);

    return {
      project: {
        id: project.id,
        name: sanitizeText(project.name, 200).text,
        description: sanitizeText(project.description, 600).text,
        status: project.status,
      },
      context: {
        objective: obj.text,
        background: bg.text,
        instructions: inst.text,
        updated_at: context?.updated_at ?? null,
      },
      truncated: obj.truncated || bg.truncated || inst.truncated,
      redactedSecrets: obj.redacted || bg.redacted || inst.redacted,
    };
  });
}

export function searchMemory(
  dbPath: string,
  allowlistPath: string,
  query: unknown,
  limitRaw: unknown
) {
  const { allowlist, error } = loadAllowlist(allowlistPath);
  if (error) {
    throw new NexusMcpError(error, true);
  }
  if (!allowlist.allowSharedMemory) {
    throw new NexusMcpError(
      "Access denied: Shared Memory is not enabled in the MCP allowlist.",
      true
    );
  }

  const limit = clampLimit(limitRaw);
  const cleanQuery = typeof query === "string" ? query.trim() : "";

  return withReadOnlyDb(dbPath, (db) => {
    const rows = (
      cleanQuery
        ? db
            .prepare(
              `SELECT id, title, content, created_at, updated_at
               FROM shared_memory
               WHERE title LIKE ? OR content LIKE ?
               ORDER BY updated_at DESC
               LIMIT ?`
            )
            .all(`%${cleanQuery}%`, `%${cleanQuery}%`, limit)
        : db
            .prepare(
              `SELECT id, title, content, created_at, updated_at
               FROM shared_memory
               ORDER BY updated_at DESC
               LIMIT ?`
            )
            .all(limit)
    ) as Array<{
      id: string;
      title: string;
      content: string;
      created_at: string;
      updated_at: string;
    }>;

    let usedChars = 0;
    let truncatedAny = false;
    let redactedAny = false;
    const items = [];

    for (const row of rows) {
      if (usedChars >= MAX_TOTAL_CHARS) {
        truncatedAny = true;
        break;
      }
      const remaining = Math.max(200, MAX_TOTAL_CHARS - usedChars);
      const itemMax = Math.min(MAX_ITEM_CHARS, remaining);
      const title = sanitizeText(row.title, 200);
      const content = sanitizeText(row.content, itemMax);
      usedChars += title.text.length + content.text.length;
      truncatedAny = truncatedAny || content.truncated;
      redactedAny = redactedAny || title.redacted || content.redacted;
      items.push({
        id: row.id,
        title: title.text,
        content: content.text,
        updated_at: row.updated_at,
      });
    }

    return {
      query: cleanQuery,
      count: items.length,
      truncated: truncatedAny,
      redactedSecrets: redactedAny,
      items,
    };
  });
}

export function searchKnowledge(
  dbPath: string,
  allowlistPath: string,
  query: unknown,
  limitRaw: unknown
) {
  const { allowlist, error } = loadAllowlist(allowlistPath);
  if (error) {
    throw new NexusMcpError(error, true);
  }
  if (!allowlist.allowKnowledgeLibrary) {
    throw new NexusMcpError(
      "Access denied: Knowledge Library is not enabled in the MCP allowlist.",
      true
    );
  }

  const limit = clampLimit(limitRaw);
  const cleanQuery = typeof query === "string" ? query.trim() : "";

  return withReadOnlyDb(dbPath, (db) => {
    const rows = (
      cleanQuery
        ? db
            .prepare(
              `SELECT id, title, content, source, created_at
               FROM knowledge_items
               WHERE title LIKE ? OR content LIKE ? OR COALESCE(source, '') LIKE ?
               ORDER BY created_at DESC
               LIMIT ?`
            )
            .all(`%${cleanQuery}%`, `%${cleanQuery}%`, `%${cleanQuery}%`, limit)
        : db
            .prepare(
              `SELECT id, title, content, source, created_at
               FROM knowledge_items
               ORDER BY created_at DESC
               LIMIT ?`
            )
            .all(limit)
    ) as Array<{
      id: string;
      title: string;
      content: string;
      source: string | null;
      created_at: string;
    }>;

    let usedChars = 0;
    let truncatedAny = false;
    let redactedAny = false;
    const items = [];

    for (const row of rows) {
      if (usedChars >= MAX_TOTAL_CHARS) {
        truncatedAny = true;
        break;
      }
      const remaining = Math.max(200, MAX_TOTAL_CHARS - usedChars);
      const itemMax = Math.min(MAX_ITEM_CHARS, remaining);
      const title = sanitizeText(row.title, 200);
      const content = sanitizeText(row.content, itemMax);
      const source = sanitizeText(row.source, 300);
      usedChars += title.text.length + content.text.length + source.text.length;
      truncatedAny = truncatedAny || content.truncated;
      redactedAny = redactedAny || title.redacted || content.redacted || source.redacted;
      items.push({
        id: row.id,
        title: title.text,
        source: source.text || null,
        content: content.text,
        created_at: row.created_at,
      });
    }

    return {
      query: cleanQuery,
      count: items.length,
      truncated: truncatedAny,
      redactedSecrets: redactedAny,
      items,
    };
  });
}

export function listHandoffs(
  dbPath: string,
  allowlistPath: string,
  projectIdRaw: unknown,
  statusRaw: unknown,
  limitRaw: unknown
) {
  const { allowlist, error } = loadAllowlist(allowlistPath);
  if (error) {
    throw new NexusMcpError(error, true);
  }

  const limit = clampLimit(limitRaw);
  const statusFilter =
    typeof statusRaw === "string" && statusRaw.trim()
      ? statusRaw.trim().toLowerCase()
      : "approved";

  if (!["approved", "pending", "rejected", "all"].includes(statusFilter)) {
    throw new NexusMcpError(
      "Parameter 'status' must be one of: approved, pending, rejected, all."
    );
  }

  let targetProjectIds = allowlist.allowedProjectIds;
  if (typeof projectIdRaw === "string" && projectIdRaw.trim()) {
    const requested = projectIdRaw.trim();
    if (!allowlist.allowedProjectIds.includes(requested)) {
      throw new NexusMcpError(
        `Access denied: project "${requested}" is not in the MCP allowlist.`,
        true
      );
    }
    targetProjectIds = [requested];
  }

  if (targetProjectIds.length === 0) {
    return { handoffs: [], count: 0, statusFilter };
  }

  return withReadOnlyDb(dbPath, (db) => {
    if (!hasTable(db, "mcp_handoffs")) {
      return { handoffs: [], count: 0, statusFilter };
    }

    const placeholders = targetProjectIds.map(() => "?").join(", ");
    const params: Array<string | number> = [...targetProjectIds];
    let statusClause = "";
    if (statusFilter !== "all") {
      statusClause = "AND status = ?";
      params.push(statusFilter);
    }
    params.push(limit);

    const rows = db
      .prepare(
        `SELECT id, project_id, source_ai, destination_ai, title, next_action, status, created_at, reviewed_at
         FROM mcp_handoffs
         WHERE project_id IN (${placeholders}) ${statusClause}
         ORDER BY created_at DESC
         LIMIT ?`
      )
      .all(...params) as Array<{
      id: string;
      project_id: string;
      source_ai: string;
      destination_ai: string;
      title: string;
      next_action: string;
      status: string;
      created_at: string;
      reviewed_at: string | null;
    }>;

    return {
      statusFilter,
      count: rows.length,
      handoffs: rows.map((row) => ({
        id: row.id,
        projectId: row.project_id,
        sourceAi: sanitizeText(row.source_ai, 100).text,
        destinationAi: sanitizeText(row.destination_ai, 100).text,
        title: sanitizeText(row.title, 200).text,
        nextAction: sanitizeText(row.next_action, 300).text,
        status: row.status,
        createdAt: row.created_at,
        reviewedAt: row.reviewed_at,
      })),
    };
  });
}

export function getHandoff(
  dbPath: string,
  allowlistPath: string,
  handoffIdRaw: unknown
) {
  if (typeof handoffIdRaw !== "string" || !handoffIdRaw.trim()) {
    throw new NexusMcpError("Parameter 'handoffId' must be a non-empty string.");
  }

  const cleanId = handoffIdRaw.trim();
  const { allowlist, error } = loadAllowlist(allowlistPath);
  if (error) {
    throw new NexusMcpError(error, true);
  }

  return withReadOnlyDb(dbPath, (db) => {
    if (!hasTable(db, "mcp_handoffs")) {
      throw new NexusMcpError(`Handoff "${cleanId}" was not found.`);
    }

    const row = db
      .prepare(
        `SELECT id, project_id, source_ai, destination_ai, title, objective, context,
                instructions, constraints, progress, next_action, status, created_at, reviewed_at
         FROM mcp_handoffs
         WHERE id = ?`
      )
      .get(cleanId) as
      | {
          id: string;
          project_id: string;
          source_ai: string;
          destination_ai: string;
          title: string;
          objective: string;
          context: string;
          instructions: string;
          constraints: string;
          progress: string;
          next_action: string;
          status: string;
          created_at: string;
          reviewed_at: string | null;
        }
      | undefined;

    if (!row) {
      throw new NexusMcpError(`Handoff "${cleanId}" was not found.`);
    }

    if (!allowlist.allowedProjectIds.includes(row.project_id)) {
      throw new NexusMcpError(
        `Access denied: handoff "${cleanId}" belongs to a project not in the MCP allowlist.`,
        true
      );
    }

    const obj = sanitizeText(row.objective, MAX_HANDOFF_FIELD_CHARS);
    const ctx = sanitizeText(row.context, MAX_HANDOFF_FIELD_CHARS);
    const inst = sanitizeText(row.instructions, MAX_HANDOFF_FIELD_CHARS);
    const con = sanitizeText(row.constraints, MAX_HANDOFF_FIELD_CHARS);
    const prog = sanitizeText(row.progress, MAX_HANDOFF_FIELD_CHARS);
    const next = sanitizeText(row.next_action, MAX_HANDOFF_FIELD_CHARS);

    return {
      id: row.id,
      projectId: row.project_id,
      sourceAi: sanitizeText(row.source_ai, 100).text,
      destinationAi: sanitizeText(row.destination_ai, 100).text,
      title: sanitizeText(row.title, 200).text,
      objective: obj.text,
      context: ctx.text,
      instructions: inst.text,
      constraints: con.text,
      progress: prog.text,
      nextAction: next.text,
      status: row.status,
      createdAt: row.created_at,
      reviewedAt: row.reviewed_at,
      truncated:
        obj.truncated ||
        ctx.truncated ||
        inst.truncated ||
        con.truncated ||
        prog.truncated ||
        next.truncated,
      redactedSecrets:
        obj.redacted ||
        ctx.redacted ||
        inst.redacted ||
        con.redacted ||
        prog.redacted ||
        next.redacted,
    };
  });
}

export interface CreateHandoffInput {
  projectId: unknown;
  title: unknown;
  sourceAi?: unknown;
  destinationAi?: unknown;
  objective?: unknown;
  context?: unknown;
  instructions?: unknown;
  constraints?: unknown;
  progress?: unknown;
  nextAction?: unknown;
}

export function createHandoff(
  dbPath: string,
  allowlistPath: string,
  input: CreateHandoffInput
) {
  const { allowlist, error } = loadAllowlist(allowlistPath);
  if (error) {
    throw new NexusMcpError(error, true);
  }
  if (!allowlist.allowHandoffWrite) {
    throw new NexusMcpError(
      "Access denied: MCP handoff writing is disabled. Enable 'Allow writing Project Handoffs' in AI Nexus Settings.",
      true
    );
  }

  if (typeof input.projectId !== "string" || !input.projectId.trim()) {
    throw new NexusMcpError("Parameter 'projectId' must be a non-empty string.");
  }
  if (typeof input.title !== "string" || !input.title.trim()) {
    throw new NexusMcpError("Parameter 'title' must be a non-empty string.");
  }

  const projectId = input.projectId.trim();
  if (!allowlist.allowedProjectIds.includes(projectId)) {
    throw new NexusMcpError(
      `Access denied: project "${projectId}" is not in the MCP allowlist.`,
      true
    );
  }

  const title = sanitizeText(input.title.trim(), 200);
  const sourceAi = sanitizeText(
    typeof input.sourceAi === "string" ? input.sourceAi : "External AI",
    100
  );
  const destinationAi = sanitizeText(
    typeof input.destinationAi === "string" ? input.destinationAi : "",
    100
  );
  const objective = sanitizeText(
    typeof input.objective === "string" ? input.objective : "",
    MAX_HANDOFF_FIELD_CHARS
  );
  const context = sanitizeText(
    typeof input.context === "string" ? input.context : "",
    MAX_HANDOFF_FIELD_CHARS
  );
  const instructions = sanitizeText(
    typeof input.instructions === "string" ? input.instructions : "",
    MAX_HANDOFF_FIELD_CHARS
  );
  const constraints = sanitizeText(
    typeof input.constraints === "string" ? input.constraints : "",
    MAX_HANDOFF_FIELD_CHARS
  );
  const progress = sanitizeText(
    typeof input.progress === "string" ? input.progress : "",
    MAX_HANDOFF_FIELD_CHARS
  );
  const nextAction = sanitizeText(
    typeof input.nextAction === "string" ? input.nextAction : "",
    MAX_HANDOFF_FIELD_CHARS
  );

  const redactedSecrets =
    title.redacted ||
    sourceAi.redacted ||
    destinationAi.redacted ||
    objective.redacted ||
    context.redacted ||
    instructions.redacted ||
    constraints.redacted ||
    progress.redacted ||
    nextAction.redacted;

  const truncated =
    title.truncated ||
    objective.truncated ||
    context.truncated ||
    instructions.truncated ||
    constraints.truncated ||
    progress.truncated ||
    nextAction.truncated;

  return withHandoffWriteDb(dbPath, (db) => {
    const project = db
      .prepare("SELECT id, name FROM projects WHERE id = ?")
      .get(projectId) as { id: string; name: string } | undefined;
    if (!project) {
      throw new NexusMcpError(`Project "${projectId}" was not found.`);
    }

    const id = crypto.randomUUID();
    db.prepare(
      `INSERT INTO mcp_handoffs
        (id, project_id, source_ai, destination_ai, title, objective, context,
         instructions, constraints, progress, next_action, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`
    ).run(
      id,
      projectId,
      sourceAi.text,
      destinationAi.text,
      title.text,
      objective.text,
      context.text,
      instructions.text,
      constraints.text,
      progress.text,
      nextAction.text
    );

    return {
      handoffId: id,
      projectId,
      projectName: sanitizeText(project.name, 200).text,
      status: "pending" as HandoffStatus,
      truncated,
      redactedSecrets,
      note: "Saved to the pending handoff queue. Open AI Nexus Settings to review and approve before another AI treats it as approved.",
    };
  });
}
