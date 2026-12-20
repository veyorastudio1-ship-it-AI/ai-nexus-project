# AI Nexus MCP Server (`nexus-mcp`)

Read-only **STDIO** Model Context Protocol (MCP) server for **AI Nexus**.

It lets MCP-compatible AI clients (such as Claude Desktop or Cursor) read explicitly allowlisted local projects, Shared Memory, and Knowledge Library **even when the AI Nexus desktop window is closed**.

## Security Guarantees (v0.1.0)

- **Read-only only:** Opens `ai_nexus.db` with `{ readOnly: true }` and `PRAGMA query_only = ON`.
- **Deny by default:** Reads `mcp-allowlist.json` on every request; if missing or invalid, all access is denied.
- **No API keys exposed:** Never queries `ai_connections` or Windows Credential Manager.
- **Bounded & redacted output:** Limits result count (`1–20`), truncates long text, and masks common API token patterns (`sk-...`, `AIza...`, `ghp_...`, etc.) before returning content.
- **Zero runtime dependencies:** Uses Node.js 22+/24+ built-in `node:sqlite`.

## Tools Exposed

1. `list_projects` — List allowlisted projects.
2. `get_project_context` — Read objective, background, and instructions for one allowlisted project.
3. `search_memory` — Search Shared Memory (only if `allowSharedMemory: true`).
4. `search_knowledge` — Search Knowledge Library (only if `allowKnowledgeLibrary: true`).

## Default Paths (Windows)

AI Nexus desktop stores both files inside Tauri's `AppConfig` directory:

- Database: `%APPDATA%\org.ainexus.desktop\ai_nexus.db`
- Allowlist: `%APPDATA%\org.ainexus.desktop\mcp-allowlist.json`

You can configure the allowlist directly inside **AI Nexus → Settings → MCP Access (Read-Only)**.

You can also override paths with environment variables (`AI_NEXUS_DB_PATH`, `AI_NEXUS_ALLOWLIST_PATH`) or CLI flags (`--db`, `--allowlist`).

## Setup Example (Claude Desktop)

Add this to `%APPDATA%\Claude\claude_desktop_config.json` (replace `<REPO_PATH>` with your local folder, e.g. `D:\\ai-nexus-foundation\\ai-nexus`):

```json
{
  "mcpServers": {
    "ai-nexus": {
      "command": "node",
      "args": [
        "<REPO_PATH>\\packages\\nexus-mcp\\src\\index.ts"
      ]
    }
  }
}
```

## Setup Example (Cursor)

Add the same `ai-nexus` entry to `.cursor/mcp.json` or Cursor's global MCP settings.

## Run Tests

```bash
cd packages/nexus-mcp
npm test
```
