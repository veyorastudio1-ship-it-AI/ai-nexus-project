import { appendAuditLog } from "./audit.ts";
import {
  NexusMcpError,
  createHandoff,
  getHandoff,
  getProjectContext,
  listHandoffs,
  listProjects,
  searchKnowledge,
  searchMemory,
} from "./db.ts";
import type { ResolvedNexusPaths } from "./paths.ts";

const SUPPORTED_PROTOCOL_VERSIONS = [
  "2025-06-18",
  "2025-03-26",
  "2024-11-05",
];

const SERVER_INFO = {
  name: "ai-nexus-mcp",
  version: "0.4.0",
};

export interface RequestMeta {
  transport: "stdio" | "http";
  clientName?: string;
}

export const MCP_TOOLS = [
  {
    name: "list_projects",
    description:
      "List AI Nexus projects that the user has explicitly allowed in the MCP allowlist (read-only).",
    inputSchema: {
      type: "object",
      properties: {},
      additionalProperties: false,
    },
  },
  {
    name: "get_project_context",
    description:
      "Read objective, background, and instructions for one allowlisted AI Nexus project (read-only).",
    inputSchema: {
      type: "object",
      properties: {
        projectId: {
          type: "string",
          description: "The ID of the project returned by list_projects.",
        },
      },
      required: ["projectId"],
      additionalProperties: false,
    },
  },
  {
    name: "search_memory",
    description:
      "Search reusable items inside AI Nexus Shared Memory when enabled in the MCP allowlist (read-only).",
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Optional search keyword. Leave empty to list recent memories.",
        },
        limit: {
          type: "number",
          description: "Maximum number of results to return (1-20, default 10).",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "search_knowledge",
    description:
      "Search documents inside AI Nexus Knowledge Library when enabled in the MCP allowlist (read-only).",
    inputSchema: {
      type: "object",
      properties: {
        query: {
          type: "string",
          description: "Optional search keyword. Leave empty to list recent documents.",
        },
        limit: {
          type: "number",
          description: "Maximum number of results to return (1-20, default 10).",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "list_handoffs",
    description:
      "List AI-to-AI handoff packages for allowlisted projects. Defaults to 'approved' handoffs so unapproved drafts are not treated as trusted context.",
    inputSchema: {
      type: "object",
      properties: {
        projectId: {
          type: "string",
          description: "Optional project ID filter (must be in the MCP allowlist).",
        },
        status: {
          type: "string",
          enum: ["approved", "pending", "rejected", "all"],
          description: "Status filter (default: approved).",
        },
        limit: {
          type: "number",
          description: "Maximum number of results to return (1-20, default 10).",
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: "get_handoff",
    description:
      "Read the full details (PRD/objective, context, instructions, constraints, progress, next action) of one handoff package belonging to an allowlisted project.",
    inputSchema: {
      type: "object",
      properties: {
        handoffId: {
          type: "string",
          description: "The ID returned by list_handoffs or create_handoff.",
        },
      },
      required: ["handoffId"],
      additionalProperties: false,
    },
  },
  {
    name: "create_handoff",
    description:
      "Submit a new project handoff (PRD/design/next steps) into AI Nexus's pending approval queue for an allowlisted project. Requires explicit write permission in AI Nexus Settings and never overwrites project context directly.",
    inputSchema: {
      type: "object",
      properties: {
        projectId: {
          type: "string",
          description: "The ID of the target allowlisted project.",
        },
        title: {
          type: "string",
          description: "Short title for this handoff package.",
        },
        sourceAi: {
          type: "string",
          description: "Name of the AI client creating this handoff (e.g. ChatGPT Desktop).",
        },
        destinationAi: {
          type: "string",
          description: "Intended next AI client (e.g. Claude Desktop).",
        },
        objective: {
          type: "string",
          description: "Goal / PRD summary.",
        },
        context: {
          type: "string",
          description: "Relevant background, design decisions, or architecture notes.",
        },
        instructions: {
          type: "string",
          description: "Step-by-step instructions for the next AI.",
        },
        constraints: {
          type: "string",
          description: "Guardrails, limitations, or things to avoid.",
        },
        progress: {
          type: "string",
          description: "What has already been completed.",
        },
        nextAction: {
          type: "string",
          description: "The single clearest next action to continue work.",
        },
      },
      required: ["projectId", "title"],
      additionalProperties: false,
    },
  },
] as const;

export interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string };
}

function makeToolSuccess(payload: unknown) {
  return {
    content: [
      {
        type: "text",
        text: JSON.stringify(payload, null, 2),
      },
    ],
    isError: false,
  };
}

function makeToolError(message: string) {
  return {
    content: [
      {
        type: "text",
        text: message,
      },
    ],
    isError: true,
  };
}

function summarizeResult(toolName: string, data: unknown): string {
  if (!data || typeof data !== "object") return "ok";
  const record = data as Record<string, unknown>;
  if (toolName === "list_projects" && Array.isArray(record.projects)) {
    return `Returned ${record.projects.length} project(s)`;
  }
  if (toolName === "get_project_context") {
    return `Read project context${record.redactedSecrets ? " (secrets redacted)" : ""}`;
  }
  if ((toolName === "search_memory" || toolName === "search_knowledge") && typeof record.count === "number") {
    return `Returned ${record.count} item(s)`;
  }
  if (toolName === "list_handoffs" && typeof record.count === "number") {
    return `Returned ${record.count} handoff(s) (${String(record.statusFilter ?? "")})`;
  }
  if (toolName === "get_handoff") {
    return `Read handoff (${String(record.status ?? "")})`;
  }
  if (toolName === "create_handoff") {
    return `Queued pending handoff ${String(record.handoffId ?? "")}`;
  }
  return "ok";
}

export function handleJsonRpcMessage(
  msg: JsonRpcRequest,
  paths: ResolvedNexusPaths,
  meta: RequestMeta = { transport: "stdio" },
  onClientIdentified?: (name: string) => void
): JsonRpcResponse | null {
  if (!msg || typeof msg !== "object" || msg.jsonrpc !== "2.0") {
    return {
      jsonrpc: "2.0",
      id: msg?.id ?? null,
      error: { code: -32600, message: "Invalid JSON-RPC 2.0 request." },
    };
  }

  const hasId = Object.prototype.hasOwnProperty.call(msg, "id");
  const method = msg.method;
  if (typeof method !== "string") {
    return {
      jsonrpc: "2.0",
      id: msg.id ?? null,
      error: { code: -32600, message: "Missing method." },
    };
  }

  if (!hasId) {
    return null;
  }

  const id = msg.id ?? null;

  if (method === "initialize") {
    const requestedVersion =
      typeof msg.params?.protocolVersion === "string"
        ? msg.params.protocolVersion
        : "";
    const negotiated = SUPPORTED_PROTOCOL_VERSIONS.includes(requestedVersion)
      ? requestedVersion
      : SUPPORTED_PROTOCOL_VERSIONS[0];

    const clientInfo = msg.params?.clientInfo as Record<string, unknown> | undefined;
    if (clientInfo && typeof clientInfo.name === "string" && clientInfo.name.trim()) {
      const label =
        typeof clientInfo.version === "string" && clientInfo.version.trim()
          ? `${clientInfo.name.trim()}/${clientInfo.version.trim()}`
          : clientInfo.name.trim();
      onClientIdentified?.(label);
    }

    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: negotiated,
        capabilities: {
          tools: {},
        },
        serverInfo: SERVER_INFO,
      },
    };
  }

  if (method === "ping") {
    return {
      jsonrpc: "2.0",
      id,
      result: {},
    };
  }

  if (method === "tools/list") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        tools: MCP_TOOLS,
      },
    };
  }

  if (method === "tools/call") {
    const toolName = typeof msg.params?.name === "string" ? msg.params.name : "";
    const args =
      msg.params?.arguments && typeof msg.params.arguments === "object"
        ? (msg.params.arguments as Record<string, unknown>)
        : {};
    const projectId =
      typeof args.projectId === "string" && args.projectId.trim()
        ? args.projectId.trim()
        : undefined;
    const client = meta.clientName || (meta.transport === "http" ? "http-client" : "stdio-client");

    try {
      let data: unknown;
      switch (toolName) {
        case "list_projects":
          data = listProjects(paths.dbPath, paths.allowlistPath);
          break;
        case "get_project_context":
          data = getProjectContext(paths.dbPath, paths.allowlistPath, args.projectId);
          break;
        case "search_memory":
          data = searchMemory(paths.dbPath, paths.allowlistPath, args.query, args.limit);
          break;
        case "search_knowledge":
          data = searchKnowledge(
            paths.dbPath,
            paths.allowlistPath,
            args.query,
            args.limit
          );
          break;
        case "list_handoffs":
          data = listHandoffs(
            paths.dbPath,
            paths.allowlistPath,
            args.projectId,
            args.status,
            args.limit
          );
          break;
        case "get_handoff":
          data = getHandoff(paths.dbPath, paths.allowlistPath, args.handoffId);
          break;
        case "create_handoff":
          data = createHandoff(paths.dbPath, paths.allowlistPath, {
            projectId: args.projectId,
            title: args.title,
            sourceAi: args.sourceAi ?? client,
            destinationAi: args.destinationAi,
            objective: args.objective,
            context: args.context,
            instructions: args.instructions,
            constraints: args.constraints,
            progress: args.progress,
            nextAction: args.nextAction,
          });
          break;
        default:
          appendAuditLog(paths.auditLogPath, {
            transport: meta.transport,
            client,
            tool: toolName || "unknown",
            outcome: "error",
            summary: `Unknown tool requested`,
          });
          return {
            jsonrpc: "2.0",
            id,
            error: {
              code: -32602,
              message: `Unknown tool: ${String(toolName)}`,
            },
          };
      }

      appendAuditLog(paths.auditLogPath, {
        transport: meta.transport,
        client,
        tool: toolName,
        outcome: "allowed",
        projectId,
        summary: summarizeResult(toolName, data),
      });

      return {
        jsonrpc: "2.0",
        id,
        result: makeToolSuccess(data),
      };
    } catch (err) {
      const denied = err instanceof NexusMcpError && err.denied;
      const message =
        err instanceof NexusMcpError
          ? err.message
          : `Tool error: ${err instanceof Error ? err.message : String(err)}`;
      appendAuditLog(paths.auditLogPath, {
        transport: meta.transport,
        client,
        tool: toolName || "unknown",
        outcome: denied ? "denied" : "error",
        projectId,
        summary: message,
      });
      return {
        jsonrpc: "2.0",
        id,
        result: makeToolError(message),
      };
    }
  }

  return {
    jsonrpc: "2.0",
    id,
    error: {
      code: -32601,
      message: `Method not found: ${method}`,
    },
  };
}
