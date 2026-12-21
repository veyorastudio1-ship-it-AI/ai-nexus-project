import os from "node:os";
import path from "node:path";

export const APP_IDENTIFIER = "org.ainexus.desktop";
export const DB_FILENAME = "ai_nexus.db";
export const ALLOWLIST_FILENAME = "mcp-allowlist.json";
export const AUDIT_LOG_FILENAME = "mcp-audit.log.jsonl";
export const HTTP_CONFIG_FILENAME = "mcp-http.json";

export interface ResolvedNexusPaths {
  configDir: string;
  dbPath: string;
  allowlistPath: string;
  auditLogPath: string;
  httpConfigPath: string;
}

export function getDefaultConfigDir(): string {
  const platform = process.platform;
  const home = os.homedir();

  if (platform === "win32") {
    const appData = process.env.APPDATA || path.join(home, "AppData", "Roaming");
    return path.join(appData, APP_IDENTIFIER);
  }

  if (platform === "darwin") {
    return path.join(home, "Library", "Application Support", APP_IDENTIFIER);
  }

  const xdgConfig = process.env.XDG_CONFIG_HOME || path.join(home, ".config");
  return path.join(xdgConfig, APP_IDENTIFIER);
}

export function resolveNexusPaths(argv: string[] = process.argv.slice(2)): ResolvedNexusPaths {
  const configDir = getDefaultConfigDir();
  let dbPath = process.env.AI_NEXUS_DB_PATH?.trim() || path.join(configDir, DB_FILENAME);
  let allowlistPath =
    process.env.AI_NEXUS_ALLOWLIST_PATH?.trim() ||
    path.join(configDir, ALLOWLIST_FILENAME);
  let auditLogPath =
    process.env.AI_NEXUS_AUDIT_LOG_PATH?.trim() ||
    path.join(configDir, AUDIT_LOG_FILENAME);
  let httpConfigPath =
    process.env.AI_NEXUS_HTTP_CONFIG_PATH?.trim() ||
    path.join(configDir, HTTP_CONFIG_FILENAME);

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    const next = argv[i + 1];
    if (arg === "--db" && next) {
      dbPath = path.resolve(next);
      i += 1;
    } else if (arg === "--allowlist" && next) {
      allowlistPath = path.resolve(next);
      i += 1;
    } else if (arg === "--audit-log" && next) {
      auditLogPath = path.resolve(next);
      i += 1;
    } else if (arg === "--http-config" && next) {
      httpConfigPath = path.resolve(next);
      i += 1;
    }
  }

  return { configDir, dbPath, allowlistPath, auditLogPath, httpConfigPath };
}
