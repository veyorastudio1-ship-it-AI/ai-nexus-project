import fs from "node:fs";

export const DEFAULT_HTTP_PORT = 39120;
export const MIN_BEARER_TOKEN_LENGTH = 32;

export interface McpHttpConfig {
  version: 1;
  enabled: boolean;
  port: number;
  bearerToken: string;
  allowedOrigins: string[];
}

export function createDefaultHttpConfig(): McpHttpConfig {
  return {
    version: 1,
    enabled: false,
    port: DEFAULT_HTTP_PORT,
    bearerToken: "",
    allowedOrigins: [],
  };
}

export function sanitizePort(raw: unknown): number {
  const num = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isInteger(num) || num < 1024 || num > 65535) {
    return DEFAULT_HTTP_PORT;
  }
  return num;
}

export function loadHttpConfig(httpConfigPath: string): {
  config: McpHttpConfig;
  configured: boolean;
  error?: string;
} {
  if (!fs.existsSync(httpConfigPath)) {
    return {
      config: createDefaultHttpConfig(),
      configured: false,
    };
  }

  try {
    const raw = fs.readFileSync(httpConfigPath, "utf8");
    const parsed = JSON.parse(raw) as Partial<McpHttpConfig>;
    if (!parsed || typeof parsed !== "object") {
      return {
        config: createDefaultHttpConfig(),
        configured: false,
        error: "mcp-http.json is not a valid JSON object.",
      };
    }

    const allowedOrigins = Array.isArray(parsed.allowedOrigins)
      ? Array.from(
          new Set(
            parsed.allowedOrigins
              .filter((item): item is string => typeof item === "string")
              .map((item) => item.trim().replace(/\/+$/, ""))
              .filter((item) => item.startsWith("https://") || item.startsWith("http://localhost") || item.startsWith("http://127.0.0.1"))
          )
        )
      : [];

    return {
      config: {
        version: 1,
        enabled: parsed.enabled === true,
        port: sanitizePort(parsed.port),
        bearerToken: typeof parsed.bearerToken === "string" ? parsed.bearerToken.trim() : "",
        allowedOrigins,
      },
      configured: true,
    };
  } catch (err) {
    return {
      config: createDefaultHttpConfig(),
      configured: false,
      error: `Failed to parse mcp-http.json: ${err instanceof Error ? err.message : String(err)}`,
    };
  }
}

export function isOriginAllowed(origin: string | undefined, allowedOrigins: string[]): boolean {
  if (!origin) return true; // Non-browser clients (curl, tunnels, desktop connectors) send no Origin.
  const normalized = origin.trim().replace(/\/+$/, "");
  if (
    normalized === "http://localhost" ||
    normalized.startsWith("http://localhost:") ||
    normalized === "http://127.0.0.1" ||
    normalized.startsWith("http://127.0.0.1:")
  ) {
    return true;
  }
  return allowedOrigins.includes(normalized);
}
