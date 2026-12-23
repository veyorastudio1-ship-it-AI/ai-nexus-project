import { invoke } from "@tauri-apps/api/core";

export interface McpAllowlist {
  version: number;
  allowSharedMemory: boolean;
  allowKnowledgeLibrary: boolean;
  allowHandoffWrite: boolean;
  allowedProjectIds: string[];
}

export interface McpConfigPaths {
  configDir: string;
  dbPath: string;
  allowlistPath: string;
  auditLogPath: string;
  httpConfigPath: string;
}

export interface McpAuditEntry {
  timestamp: string;
  transport: string;
  client: string;
  tool: string;
  outcome: string;
  projectId?: string;
  summary: string;
}

export interface McpHttpConfig {
  version: number;
  enabled: boolean;
  port: number;
  bearerToken: string;
  allowedOrigins: string[];
}

export function createDefaultMcpAllowlist(): McpAllowlist {
  return {
    version: 2,
    allowSharedMemory: false,
    allowKnowledgeLibrary: false,
    allowHandoffWrite: false,
    allowedProjectIds: [],
  };
}

export function createDefaultMcpHttpConfig(): McpHttpConfig {
  return {
    version: 1,
    enabled: false,
    port: 39120,
    bearerToken: "",
    allowedOrigins: [],
  };
}

export function generateBearerToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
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

export async function getMcpAuditLogs(limit = 50): Promise<McpAuditEntry[]> {
  return invoke<McpAuditEntry[]>("get_mcp_audit_logs", { limit });
}

export async function clearMcpAuditLogs(): Promise<void> {
  return invoke<void>("clear_mcp_audit_logs");
}

export async function getMcpHttpConfig(): Promise<McpHttpConfig> {
  return invoke<McpHttpConfig>("get_mcp_http_config");
}

export async function saveMcpHttpConfig(
  config: McpHttpConfig
): Promise<McpHttpConfig> {
  return invoke<McpHttpConfig>("save_mcp_http_config", { config });
}

export type ChatGptTunnelPhase = "stopped" | "starting" | "running" | "error";

export interface ChatGptTunnelStatus {
  status: ChatGptTunnelPhase;
  mcpUrl: string | null;
  error: string | null;
  cloudflaredFound: boolean;
  mcpServerFound: boolean;
  nodeFound: boolean;
  toolsDir: string;
}

export async function getChatGptTunnelStatus(): Promise<ChatGptTunnelStatus> {
  return invoke<ChatGptTunnelStatus>("get_chatgpt_tunnel_status");
}

export async function startChatGptTunnel(): Promise<ChatGptTunnelStatus> {
  return invoke<ChatGptTunnelStatus>("start_chatgpt_tunnel");
}

export async function stopChatGptTunnel(): Promise<ChatGptTunnelStatus> {
  return invoke<ChatGptTunnelStatus>("stop_chatgpt_tunnel");
}
