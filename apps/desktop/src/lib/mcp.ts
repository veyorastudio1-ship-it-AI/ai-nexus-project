import { invoke } from "@tauri-apps/api/core";

export interface McpAllowlist {
  version: number;
  allowSharedMemory: boolean;
  allowKnowledgeLibrary: boolean;
  allowedProjectIds: string[];
}

export interface McpConfigPaths {
  configDir: string;
  dbPath: string;
  allowlistPath: string;
}

export function createDefaultMcpAllowlist(): McpAllowlist {
  return {
    version: 1,
    allowSharedMemory: false,
    allowKnowledgeLibrary: false,
    allowedProjectIds: [],
  };
}

export async function getMcpConfigPaths(): Promise<McpConfigPaths> {
  return invoke<McpConfigPaths>("get_mcp_config_paths");
}

export async function getMcpAllowlist(): Promise<McpAllowlist> {
  return invoke<McpAllowlist>("get_mcp_allowlist");
}

export async function saveMcpAllowlist(
  allowlist: McpAllowlist
): Promise<McpAllowlist> {
  return invoke<McpAllowlist>("save_mcp_allowlist", { allowlist });
}
