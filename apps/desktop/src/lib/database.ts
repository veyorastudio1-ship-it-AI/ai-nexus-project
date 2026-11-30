import Database from "@tauri-apps/plugin-sql";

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
  return database;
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
    package_data: JSON.parse(item.package_data) as TransferPackage,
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
    package_data: JSON.parse(result[0].package_data) as TransferPackage,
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
