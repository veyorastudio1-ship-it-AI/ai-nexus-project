import {
  NexusMcpError,
  getProjectContext,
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
  version: "0.1.0",
};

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
] as const;

interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
}

interface JsonRpcResponse {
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

export function handleJsonRpcMessage(
  msg: JsonRpcRequest,
  paths: ResolvedNexusPaths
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

  // Notifications have no id and require no response.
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
    const toolName = msg.params?.name;
    const args =
      msg.params?.arguments && typeof msg.params.arguments === "object"
        ? (msg.params.arguments as Record<string, unknown>)
        : {};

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
        default:
          return {
            jsonrpc: "2.0",
            id,
            error: {
              code: -32602,
              message: `Unknown tool: ${String(toolName)}`,
            },
          };
      }

      return {
        jsonrpc: "2.0",
        id,
        result: makeToolSuccess(data),
      };
    } catch (err) {
      const message =
        err instanceof NexusMcpError
          ? err.message
          : `Tool error: ${err instanceof Error ? err.message : String(err)}`;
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
