import fs from "node:fs";

export interface McpAllowlist {
  version: 1;
  allowSharedMemory: boolean;
  allowKnowledgeLibrary: boolean;
  allowedProjectIds: string[];
}

export function createDenyAllAllowlist(): McpAllowlist {
  return {
    version: 1,
    allowSharedMemory: false,
    allowKnowledgeLibrary: false,
    allowedProjectIds: [],
  };
}

export function loadAllowlist(allowlistPath: string): {
  allowlist: McpAllowlist;
  configured: boolean;
  error?: string;
} {
  if (!fs.existsSync(allowlistPath)) {
    return {
      allowlist: createDenyAllAllowlist(),
      configured: false,
    };
  }

  try {
    const raw = fs.readFileSync(allowlistPath, "utf8");
    const parsed = JSON.parse(raw) as Partial<McpAllowlist>;
    if (!parsed || typeof parsed !== "object") {
      return {
        allowlist: createDenyAllAllowlist(),
        configured: false,
        error: "Allowlist file is not a valid JSON object; denying all access.",
      };
    }

    const allowedProjectIds = Array.isArray(parsed.allowedProjectIds)
      ? Array.from(
          new Set(
            parsed.allowedProjectIds
              .filter((id): id is string => typeof id === "string")
              .map((id) => id.trim())
              .filter(Boolean)
          )
        )
      : [];

    return {
      allowlist: {
        version: 1,
        allowSharedMemory: parsed.allowSharedMemory === true,
        allowKnowledgeLibrary: parsed.allowKnowledgeLibrary === true,
        allowedProjectIds,
      },
      configured: true,
    };
  } catch (err) {
    return {
      allowlist: createDenyAllAllowlist(),
      configured: false,
      error: `Failed to parse allowlist (${err instanceof Error ? err.message : String(err)}); denying all access.`,
    };
  }
}
