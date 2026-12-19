import type {
  AIConnection,
  AITransfer,
  KnowledgeItem,
  MemoryItem,
  Project,
  ProjectContext,
} from "./database";

export interface AppSettingEntry {
  key: string;
  value: string;
  updated_at?: string;
}

export interface BackupData {
  shared_memory: MemoryItem[];
  knowledge_items: KnowledgeItem[];
  ai_connections: AIConnection[];
  app_settings: AppSettingEntry[];
  projects: Project[];
  project_contexts: ProjectContext[];
  ai_transfers: AITransfer[];
}

interface UnencryptedBackupEnvelope {
  format: "ai-nexus-backup";
  schemaVersion: 1;
  encrypted: false;
  exportedAt: string;
  sha256: string;
  data: BackupData;
}

interface EncryptedBackupEnvelope {
  format: "ai-nexus-backup";
  schemaVersion: 1;
  encrypted: true;
  exportedAt: string;
  kdf: "PBKDF2-SHA256";
  iterations: number;
  salt: string;
  iv: string;
  ciphertext: string;
}

export type BackupEnvelope =
  | UnencryptedBackupEnvelope
  | EncryptedBackupEnvelope;

const BACKUP_FORMAT = "ai-nexus-backup";
const BACKUP_SCHEMA_VERSION = 1;
const PBKDF2_ITERATIONS = 250_000;

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function computeSha256Hex(text: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(text);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return bytesToHex(new Uint8Array(digest));
}

async function deriveAesKey(
  passphrase: string,
  salt: Uint8Array,
  iterations: number
): Promise<CryptoKey> {
  const encoder = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(passphrase),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: salt as BufferSource,
      iterations,
      hash: "SHA-256",
    },
    baseKey,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

function assertValidBackupData(value: unknown): asserts value is BackupData {
  if (!value || typeof value !== "object") {
    throw new Error("Backup data is invalid or empty.");
  }
  const obj = value as Record<string, unknown>;
  const requiredArrays: (keyof BackupData)[] = [
    "shared_memory",
    "knowledge_items",
    "ai_connections",
    "app_settings",
    "projects",
    "project_contexts",
    "ai_transfers",
  ];
  for (const key of requiredArrays) {
    if (!Array.isArray(obj[key])) {
      throw new Error(`Backup file is missing required section: ${key}.`);
    }
  }
}

export function isEncryptedBackupContent(raw: string): boolean {
  try {
    const parsed = JSON.parse(raw) as Partial<BackupEnvelope>;
    return parsed?.format === BACKUP_FORMAT && parsed.encrypted === true;
  } catch {
    return false;
  }
}

export async function serializeBackup(
  data: BackupData,
  passphrase?: string
): Promise<string> {
  const dataJson = JSON.stringify(data);
  const sha256 = await computeSha256Hex(dataJson);
  const exportedAt = new Date().toISOString();
  const trimmedPassphrase = passphrase?.trim() ?? "";

  if (!trimmedPassphrase) {
    const envelope: UnencryptedBackupEnvelope = {
      format: BACKUP_FORMAT,
      schemaVersion: BACKUP_SCHEMA_VERSION,
      encrypted: false,
      exportedAt,
      sha256,
      data,
    };
    return JSON.stringify(envelope, null, 2);
  }

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveAesKey(trimmedPassphrase, salt, PBKDF2_ITERATIONS);
  const encoder = new TextEncoder();
  const innerPayload = JSON.stringify({ sha256, data });
  const encryptedBuffer = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv: iv as BufferSource },
    key,
    encoder.encode(innerPayload)
  );

  const envelope: EncryptedBackupEnvelope = {
    format: BACKUP_FORMAT,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    encrypted: true,
    exportedAt,
    kdf: "PBKDF2-SHA256",
    iterations: PBKDF2_ITERATIONS,
    salt: bytesToBase64(salt),
    iv: bytesToBase64(iv),
    ciphertext: bytesToBase64(new Uint8Array(encryptedBuffer)),
  };
  return JSON.stringify(envelope, null, 2);
}

export async function parseBackup(
  raw: string,
  passphrase?: string
): Promise<{ data: BackupData; exportedAt: string; encrypted: boolean }> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Backup file is not valid JSON.");
  }

  if (!parsed || typeof parsed !== "object") {
    throw new Error("Invalid backup file format.");
  }

  const env = parsed as Record<string, unknown>;
  if (env.format !== BACKUP_FORMAT) {
    throw new Error("Selected file is not an AI Nexus backup.");
  }
  if (env.schemaVersion !== BACKUP_SCHEMA_VERSION) {
    throw new Error(
      `Unsupported backup schema version: ${String(env.schemaVersion)}.`
    );
  }

  if (env.encrypted !== true) {
    assertValidBackupData(env.data);
    const actualHash = await computeSha256Hex(JSON.stringify(env.data));
    if (typeof env.sha256 === "string" && env.sha256 !== actualHash) {
      throw new Error("Backup integrity check failed (SHA-256 mismatch).");
    }
    return {
      data: env.data,
      exportedAt: typeof env.exportedAt === "string" ? env.exportedAt : "",
      encrypted: false,
    };
  }

  const trimmedPassphrase = passphrase?.trim() ?? "";
  if (!trimmedPassphrase) {
    throw new Error("This backup is encrypted. Please enter the passphrase.");
  }

  if (
    typeof env.salt !== "string" ||
    typeof env.iv !== "string" ||
    typeof env.ciphertext !== "string" ||
    typeof env.iterations !== "number"
  ) {
    throw new Error("Encrypted backup metadata is incomplete or corrupted.");
  }

  const salt = base64ToBytes(env.salt);
  const iv = base64ToBytes(env.iv);
  const ciphertext = base64ToBytes(env.ciphertext);
  const key = await deriveAesKey(trimmedPassphrase, salt, env.iterations);

  let decryptedBytes: ArrayBuffer;
  try {
    decryptedBytes = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: iv as BufferSource },
      key,
      ciphertext as BufferSource
    );
  } catch {
    throw new Error("Failed to decrypt backup. Check your passphrase.");
  }

  const innerJson = new TextDecoder().decode(decryptedBytes);
  const inner = JSON.parse(innerJson) as { sha256?: string; data?: unknown };
  assertValidBackupData(inner.data);

  const actualHash = await computeSha256Hex(JSON.stringify(inner.data));
  if (typeof inner.sha256 === "string" && inner.sha256 !== actualHash) {
    throw new Error("Backup integrity check failed (SHA-256 mismatch).");
  }

  return {
    data: inner.data,
    exportedAt: typeof env.exportedAt === "string" ? env.exportedAt : "",
    encrypted: true,
  };
}
