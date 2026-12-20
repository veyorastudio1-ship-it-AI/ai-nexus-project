import fs from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { loadAllowlist } from "./allowlist.ts";
import { redactPotentialSecrets, truncateText } from "./redact.ts";

export const MAX_SEARCH_LIMIT = 20;
export const DEFAULT_SEARCH_LIMIT = 10;
export const MAX_ITEM_CHARS = 1500;
export const MAX_CONTEXT_SECTION_CHARS = 4000;
export const MAX_TOTAL_CHARS = 12000;

export class NexusMcpError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NexusMcpError";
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

function withReadOnlyDb<T>(dbPath: string, fn: (db: DatabaseSync) => T): T {
  if (!fs.existsSync(dbPath)) {
    throw new NexusMcpError(
      `AI Nexus database not found at "${dbPath}". Open AI Nexus desktop at least once or set AI_NEXUS_DB_PATH.`
    );
  }

  const db = new DatabaseSync(dbPath, { readOnly: true });
  try {
    db.exec("PRAGMA busy_timeout = 5000;");
    db.exec("PRAGMA query_only = ON;");
    return fn(db);
  } finally {
    db.close();
  }
}

export function listProjects(dbPath: string, allowlistPath: string) {
  const { allowlist, configured, error } = loadAllowlist(allowlistPath);
  if (error) {
    throw new NexusMcpError(error);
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
    throw new NexusMcpError(error);
  }
  if (!allowlist.allowedProjectIds.includes(cleanId)) {
    throw new NexusMcpError(
      `Access denied: project "${cleanId}" is not in the MCP allowlist.`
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
    throw new NexusMcpError(error);
  }
  if (!allowlist.allowSharedMemory) {
    throw new NexusMcpError(
      "Access denied: Shared Memory is not enabled in the MCP allowlist."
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
    throw new NexusMcpError(error);
  }
  if (!allowlist.allowKnowledgeLibrary) {
    throw new NexusMcpError(
      "Access denied: Knowledge Library is not enabled in the MCP allowlist."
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
