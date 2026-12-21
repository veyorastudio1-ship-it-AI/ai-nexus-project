import Database from "@tauri-apps/plugin-sql";
import type { AppSettingEntry, BackupData } from "./backup";

let database: Database | null = null;

export interface MemoryItem {
  id: string;
  title: string;
  content: string;
  created_at: string;
  updated_at: string;
}

export interface KnowledgeItem {
  id: string;
  title: string;
  content: string;
  source: string | null;
  created_at: string;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  status: string;
  created_at: string;
  updated_at: string;
}
export interface TransferPackage {
  title: string;
  objective: string;
  context: string;
  instructions: string;
  constraints: string;
  progress: string;
  next_action: string;

  custom_ai_name?: string;
  custom_ai_url?: string;
}

export type TransferStatus = "draft" | "ready" | "transferred";

export interface AITransfer {
  id: string;
  title: string;
  source_ai: string;
  destination_ai: string;
  package_data: TransferPackage;
  status: TransferStatus;
  transfer_method: string;
  created_at: string;
  updated_at: string;
}
export type McpHandoffStatus = "pending" | "approved" | "rejected";

export interface McpHandoff {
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
  status: McpHandoffStatus;
  created_at: string;
  reviewed_at: string | null;
}

export interface ProjectContext {
  project_id: string;
  objective: string;
  background: string;
  instructions: string;
  updated_at: string;
}
export async function initDatabase(): Promise<Database> {
  if (database) return database;

  database = await Database.load("sqlite:ai_nexus.db");
  await database.execute("PRAGMA foreign_keys = ON");
  try {
    await database.select("PRAGMA journal_mode = WAL");
    await database.select("PRAGMA busy_timeout = 5000");
  } catch (pragmaError) {
    console.warn("Failed to enable SQLite WAL mode / busy_timeout:", pragmaError);
  }

  await database.execute(`
    CREATE TABLE IF NOT EXISTS shared_memory (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await database.execute(`
    CREATE TABLE IF NOT EXISTS knowledge_items (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      content TEXT NOT NULL,
      source TEXT,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await database.execute(`
    CREATE TABLE IF NOT EXISTS ai_connections (
      id TEXT PRIMARY KEY,
      provider TEXT NOT NULL,
      display_name TEXT NOT NULL,
      base_url TEXT,
      model TEXT,
      is_active INTEGER DEFAULT 0,
      created_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await database.execute(`
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await database.execute(`
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      description TEXT DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await database.execute(`
    CREATE TABLE IF NOT EXISTS project_contexts (
      project_id TEXT PRIMARY KEY,
      objective TEXT DEFAULT '',
      background TEXT DEFAULT '',
      instructions TEXT DEFAULT '',
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await database.execute(`
    CREATE TABLE IF NOT EXISTS ai_transfers (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      source_ai TEXT DEFAULT '',
      destination_ai TEXT DEFAULT '',
      package_data TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'draft',
      transfer_method TEXT DEFAULT '',
      created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT DEFAULT CURRENT_TIMESTAMP
    )
  `);
  await database.execute(`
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
    )
  `);

  await database.execute("PRAGMA user_version = 2");

  return database;
}

function parseTransferPackageSafe(raw: string): TransferPackage {
  try {
    const parsed = JSON.parse(raw) as Partial<TransferPackage>;
    return {
      title: typeof parsed.title === "string" ? parsed.title : "",
      objective: typeof parsed.objective === "string" ? parsed.objective : "",
      context: typeof parsed.context === "string" ? parsed.context : "",
      instructions:
        typeof parsed.instructions === "string" ? parsed.instructions : "",
      constraints:
        typeof parsed.constraints === "string" ? parsed.constraints : "",
      progress: typeof parsed.progress === "string" ? parsed.progress : "",
      next_action:
        typeof parsed.next_action === "string" ? parsed.next_action : "",
      custom_ai_name:
        typeof parsed.custom_ai_name === "string"
          ? parsed.custom_ai_name
          : undefined,
      custom_ai_url:
        typeof parsed.custom_ai_url === "string"
          ? parsed.custom_ai_url
          : undefined,
    };
  } catch (error) {
    console.warn("Corrupted transfer package JSON recovered with empty defaults:", error);
    return {
      title: "",
      objective: "",
      context: "",
      instructions: "",
      constraints: "",
      progress: "",
      next_action: "",
    };
  }
}

// SHARED MEMORY

export async function getMemories(): Promise<MemoryItem[]> {
  const db = await initDatabase();

  return db.select<MemoryItem[]>(
    "SELECT * FROM shared_memory ORDER BY created_at DESC"
  );
}

export async function addMemory(
  title: string,
  content: string
): Promise<void> {
  const db = await initDatabase();
  const id = crypto.randomUUID();

  await db.execute(
    `INSERT INTO shared_memory (id, title, content)
     VALUES ($1, $2, $3)`,
    [id, title, content]
  );
}

export async function updateMemory(
  id: string,
  title: string,
  content: string
): Promise<void> {
  const db = await initDatabase();

  await db.execute(
    `UPDATE shared_memory
     SET title = $1,
         content = $2,
         updated_at = CURRENT_TIMESTAMP
     WHERE id = $3`,
    [title, content, id]
  );
}

export async function deleteMemory(id: string): Promise<void> {
  const db = await initDatabase();

  await db.execute(
    "DELETE FROM shared_memory WHERE id = $1",
    [id]
  );
}

// KNOWLEDGE LIBRARY

export async function getKnowledgeItems(): Promise<KnowledgeItem[]> {
  const db = await initDatabase();

  return db.select<KnowledgeItem[]>(
    "SELECT * FROM knowledge_items ORDER BY created_at DESC"
  );
}

export async function addKnowledgeItem(
  title: string,
  content: string,
  source: string | null = null
): Promise<void> {
  const db = await initDatabase();
  const id = crypto.randomUUID();

  await db.execute(
    `INSERT INTO knowledge_items (id, title, content, source)
     VALUES ($1, $2, $3, $4)`,
    [id, title, content, source]
  );
}

export async function updateKnowledgeItem(
  id: string,
  title: string,
  content: string,
  source: string | null = null
): Promise<void> {
  const db = await initDatabase();

  await db.execute(
    `UPDATE knowledge_items
     SET title = $1,
         content = $2,
         source = $3
     WHERE id = $4`,
    [title, content, source, id]
  );
}

export async function deleteKnowledgeItem(id: string): Promise<void> {
  const db = await initDatabase();

  await db.execute(
    "DELETE FROM knowledge_items WHERE id = $1",
    [id]
  );
}

// AI CONNECTIONS

export interface AIConnection {
  id: string;
  provider: string;
  display_name: string;
  base_url: string | null;
  model: string | null;
  is_active: number;
  created_at: string;
}

export async function getAIConnections(): Promise<AIConnection[]> {
  const db = await initDatabase();

  return db.select<AIConnection[]>(
    "SELECT * FROM ai_connections ORDER BY created_at DESC"
  );
}

export async function addAIConnection(
  provider: string,
  displayName: string,
  baseUrl: string | null,
  model: string | null
): Promise<string> {
  const db = await initDatabase();
  const id = crypto.randomUUID();

  await db.execute(
    `INSERT INTO ai_connections
     (id, provider, display_name, base_url, model, is_active)
     VALUES ($1, $2, $3, $4, $5, 0)`,
    [id, provider, displayName, baseUrl, model]
  );

  return id;
}export async function updateAIConnection(
  id: string,
  provider: string,
  displayName: string,
  baseUrl: string | null,
  model: string | null
): Promise<void> {
  const db = await initDatabase();

  await db.execute(
    `UPDATE ai_connections
     SET provider = $1,
         display_name = $2,
         base_url = $3,
         model = $4
     WHERE id = $5`,
    [provider, displayName, baseUrl, model, id]
  );
}

export async function setAIConnectionActive(
  id: string,
  isActive: boolean
): Promise<void> {
  const db = await initDatabase();

  await db.execute(
    "UPDATE ai_connections SET is_active = $1 WHERE id = $2",
    [isActive ? 1 : 0, id]
  );
}

export async function deleteAIConnection(id: string): Promise<void> {
  const db = await initDatabase();

  await db.execute(
    "DELETE FROM ai_connections WHERE id = $1",
    [id]
  );
}
export async function getProjects(): Promise<Project[]> {
  const db = await initDatabase();

  return await db.select<Project[]>(
    "SELECT * FROM projects ORDER BY created_at DESC"
  );
}
export async function addProject(
  name: string,
  description: string
): Promise<void> {
  const db = await initDatabase();
  const id = crypto.randomUUID();

  await db.execute(
    `INSERT INTO projects (id, name, description)
     VALUES ($1, $2, $3)`,
    [id, name.trim(), description.trim()]
  );
}
export async function updateProject(
  id: string,
  name: string,
  description: string,
  status: string
): Promise<void> {
  const db = await initDatabase();

  await db.execute(
    `UPDATE projects
     SET name = $1,
         description = $2,
         status = $3,
         updated_at = CURRENT_TIMESTAMP
     WHERE id = $4`,
    [name.trim(), description.trim(), status, id]
  );
}
export async function deleteProject(id: string): Promise<void> {
  const db = await initDatabase();

  await db.execute(
    "DELETE FROM project_contexts WHERE project_id = $1",
    [id]
  );

  await db.execute(
    "DELETE FROM projects WHERE id = $1",
    [id]
  );
}
export async function getProjectContext(
  projectId: string
): Promise<ProjectContext | null> {
  const db = await initDatabase();

  const result = await db.select<ProjectContext[]>(
    "SELECT * FROM project_contexts WHERE project_id = $1",
    [projectId]
  );

  return result.length > 0 ? result[0] : null;
}

export async function saveProjectContext(
  projectId: string,
  objective: string,
  background: string,
  instructions: string
): Promise<void> {
  const db = await initDatabase();

  await db.execute(
    `INSERT INTO project_contexts (project_id, objective, background, instructions)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT(project_id) DO UPDATE SET
       objective = $2,
       background = $3,
       instructions = $4,
       updated_at = CURRENT_TIMESTAMP`,
    [projectId, objective.trim(), background.trim(), instructions.trim()]
  );
}
export async function getAppSetting(key: string): Promise<string | null> {
  const db = await initDatabase();

  const result = await db.select<{ value: string }[]>(
    "SELECT value FROM app_settings WHERE key = $1",
    [key]
  );

  return result.length > 0 ? result[0].value : null;
}

export async function setAppSetting(
  key: string,
  value: string
): Promise<void> {
  const db = await initDatabase();

  await db.execute(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES ($1, $2, CURRENT_TIMESTAMP)
     ON CONFLICT(key) DO UPDATE SET
       value = $2,
       updated_at = CURRENT_TIMESTAMP`,
    [key, value]
  );
}


 // AI TRANSFERS

export async function getTransfers(): Promise<AITransfer[]> {
  const db = await initDatabase();

  const result = await db.select<{ id: string; title: string; source_ai: string; destination_ai: string; package_data: string; status: TransferStatus; transfer_method: string; created_at: string; updated_at: string }[]>(
    "SELECT * FROM ai_transfers ORDER BY updated_at DESC"
  );

  return result.map((item) => ({
    ...item,
    package_data: parseTransferPackageSafe(item.package_data),
  }));
}

export async function getTransferById(id: string): Promise<AITransfer | null> {
  const db = await initDatabase();

  const result = await db.select<({ id: string; title: string; source_ai: string; destination_ai: string; package_data: string; status: TransferStatus; transfer_method: string; created_at: string; updated_at: string })[]>(
    "SELECT * FROM ai_transfers WHERE id = $1",
    [id]
  );

  if (result.length === 0) return null;

  return {
    ...result[0],
    package_data: parseTransferPackageSafe(result[0].package_data),
  };
}

export async function addTransfer(
  transfer: Omit<AITransfer, "id" | "created_at" | "updated_at">
): Promise<string> {
  const db = await initDatabase();
  const id = crypto.randomUUID();

  await db.execute(
    `INSERT INTO ai_transfers
      (id, title, source_ai, destination_ai, package_data, status, transfer_method)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      id,
      transfer.title.trim(),
      transfer.source_ai,
      transfer.destination_ai,
      JSON.stringify(transfer.package_data),
      transfer.status,
      transfer.transfer_method,
    ]
  );

  return id;
}
export async function updateTransfer(
  id: string,
  transfer: Omit<AITransfer, "id" | "created_at" | "updated_at">
): Promise<void> {
  const db = await initDatabase();

  await db.execute(
    `UPDATE ai_transfers
     SET title = $1,
         source_ai = $2,
         destination_ai = $3,
         package_data = $4,
         status = $5,
         transfer_method = $6,
         updated_at = CURRENT_TIMESTAMP
     WHERE id = $7`,
    [
      transfer.title,
      transfer.source_ai,
      transfer.destination_ai,
      JSON.stringify(transfer.package_data),
      transfer.status,
      transfer.transfer_method,
      id
    ]
  );
}

export async function deleteTransfer(id: string): Promise<void> {
  const db = await initDatabase();

  await db.execute(
    "DELETE FROM ai_transfers WHERE id = $1",
    [id]
  );
}


// BACKUP & RESTORE

export async function exportDatabaseData(): Promise<BackupData> {
  const db = await initDatabase();

  const [
    shared_memory,
    knowledge_items,
    ai_connections,
    app_settings,
    projects,
    project_contexts,
    rawTransfers,
  ] = await Promise.all([
    db.select<MemoryItem[]>("SELECT * FROM shared_memory"),
    db.select<KnowledgeItem[]>("SELECT * FROM knowledge_items"),
    db.select<AIConnection[]>("SELECT * FROM ai_connections"),
    db.select<AppSettingEntry[]>("SELECT * FROM app_settings"),
    db.select<Project[]>("SELECT * FROM projects"),
    db.select<ProjectContext[]>("SELECT * FROM project_contexts"),
    db.select<{
      id: string;
      title: string;
      source_ai: string;
      destination_ai: string;
      package_data: string;
      status: TransferStatus;
      transfer_method: string;
      created_at: string;
      updated_at: string;
    }[]>("SELECT * FROM ai_transfers"),
  ]);

  return {
    shared_memory,
    knowledge_items,
    ai_connections,
    app_settings,
    projects,
    project_contexts,
    ai_transfers: rawTransfers.map((item) => ({
      ...item,
      package_data: parseTransferPackageSafe(item.package_data),
    })),
  };
}

export async function importDatabaseData(
  data: BackupData,
  mode: "merge" | "replace"
): Promise<void> {
  const db = await initDatabase();

  if (mode === "replace") {
    await db.execute("DELETE FROM project_contexts");
    await db.execute("DELETE FROM projects");
    await db.execute("DELETE FROM shared_memory");
    await db.execute("DELETE FROM knowledge_items");
    await db.execute("DELETE FROM ai_connections");
    await db.execute("DELETE FROM ai_transfers");
  }

  for (const item of data.shared_memory) {
    await db.execute(
      `INSERT OR REPLACE INTO shared_memory (id, title, content, created_at, updated_at)
       VALUES ($1, $2, $3, COALESCE($4, CURRENT_TIMESTAMP), COALESCE($5, CURRENT_TIMESTAMP))`,
      [item.id, item.title, item.content, item.created_at ?? null, item.updated_at ?? null]
    );
  }

  for (const item of data.knowledge_items) {
    await db.execute(
      `INSERT OR REPLACE INTO knowledge_items (id, title, content, source, created_at)
       VALUES ($1, $2, $3, $4, COALESCE($5, CURRENT_TIMESTAMP))`,
      [item.id, item.title, item.content, item.source ?? null, item.created_at ?? null]
    );
  }

  for (const item of data.ai_connections) {
    await db.execute(
      `INSERT OR REPLACE INTO ai_connections (id, provider, display_name, base_url, model, is_active, created_at)
       VALUES ($1, $2, $3, $4, $5, $6, COALESCE($7, CURRENT_TIMESTAMP))`,
      [
        item.id,
        item.provider,
        item.display_name,
        item.base_url ?? null,
        item.model ?? null,
        item.is_active ? 1 : 0,
        item.created_at ?? null,
      ]
    );
  }

  for (const item of data.projects) {
    await db.execute(
      `INSERT OR REPLACE INTO projects (id, name, description, status, created_at, updated_at)
       VALUES ($1, $2, $3, $4, COALESCE($5, CURRENT_TIMESTAMP), COALESCE($6, CURRENT_TIMESTAMP))`,
      [
        item.id,
        item.name,
        item.description ?? "",
        item.status || "active",
        item.created_at ?? null,
        item.updated_at ?? null,
      ]
    );
  }

  for (const item of data.project_contexts) {
    await db.execute(
      `INSERT OR REPLACE INTO project_contexts (project_id, objective, background, instructions, updated_at)
       VALUES ($1, $2, $3, $4, COALESCE($5, CURRENT_TIMESTAMP))`,
      [
        item.project_id,
        item.objective ?? "",
        item.background ?? "",
        item.instructions ?? "",
        item.updated_at ?? null,
      ]
    );
  }

  for (const item of data.ai_transfers) {
    await db.execute(
      `INSERT OR REPLACE INTO ai_transfers (id, title, source_ai, destination_ai, package_data, status, transfer_method, created_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, COALESCE($8, CURRENT_TIMESTAMP), COALESCE($9, CURRENT_TIMESTAMP))`,
      [
        item.id,
        item.title ?? "",
        item.source_ai ?? "",
        item.destination_ai ?? "",
        JSON.stringify(item.package_data ?? {}),
        item.status || "draft",
        item.transfer_method ?? "",
        item.created_at ?? null,
        item.updated_at ?? null,
      ]
    );
  }

  for (const item of data.app_settings) {
    if (typeof item.key === "string" && typeof item.value === "string") {
      await db.execute(
        `INSERT OR REPLACE INTO app_settings (key, value, updated_at)
         VALUES ($1, $2, COALESCE($3, CURRENT_TIMESTAMP))`,
        [item.key, item.value, item.updated_at ?? null]
      );
    }
  }
}


// MCP HANDOFF QUEUE

export async function getMcpHandoffs(): Promise<McpHandoff[]> {
  const db = await initDatabase();
  return db.select<McpHandoff[]>(
    "SELECT * FROM mcp_handoffs ORDER BY CASE WHEN status = 'pending' THEN 0 ELSE 1 END, created_at DESC LIMIT 100"
  );
}

export async function approveMcpHandoff(
  id: string,
  applyToProjectContext: boolean
): Promise<void> {
  const db = await initDatabase();
  const rows = await db.select<McpHandoff[]>(
    "SELECT * FROM mcp_handoffs WHERE id = $1",
    [id]
  );
  if (rows.length === 0) {
    throw new Error("MCP handoff not found.");
  }
  const handoff = rows[0];
  if (handoff.status !== "pending") {
    return;
  }

  await addTransfer({
    title: handoff.title,
    source_ai: handoff.source_ai || "External AI (MCP)",
    destination_ai: handoff.destination_ai || "Claude Desktop",
    package_data: {
      title: handoff.title,
      objective: handoff.objective,
      context: handoff.context,
      instructions: handoff.instructions,
      constraints: handoff.constraints,
      progress: handoff.progress,
      next_action: handoff.next_action,
    },
    status: "ready",
    transfer_method: "MCP Handoff",
  });

  if (applyToProjectContext) {
    const backgroundParts = [handoff.context, handoff.constraints ? `Constraints:\n${handoff.constraints}` : "", handoff.progress ? `Progress:\n${handoff.progress}` : ""].filter(Boolean);
    const instructionParts = [handoff.instructions, handoff.next_action ? `Next Action:\n${handoff.next_action}` : ""].filter(Boolean);
    await saveProjectContext(
      handoff.project_id,
      handoff.objective,
      backgroundParts.join("\n\n"),
      instructionParts.join("\n\n")
    );
  }

  await db.execute(
    "UPDATE mcp_handoffs SET status = 'approved', reviewed_at = CURRENT_TIMESTAMP WHERE id = $1",
    [id]
  );
}

export async function rejectMcpHandoff(id: string): Promise<void> {
  const db = await initDatabase();
  await db.execute(
    "UPDATE mcp_handoffs SET status = 'rejected', reviewed_at = CURRENT_TIMESTAMP WHERE id = $1",
    [id]
  );
}

export async function deleteMcpHandoff(id: string): Promise<void> {
  const db = await initDatabase();
  await db.execute("DELETE FROM mcp_handoffs WHERE id = $1", [id]);
}
