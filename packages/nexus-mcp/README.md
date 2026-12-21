# nexus-mcp

Zero-dependency MCP server for **AI Nexus** using Node.js 22+/24+ built-in `node:sqlite`, `node:http`, and `node:crypto`.

## Modes

1. **Local STDIO (default)** — `npm start` (`node src/index.ts`)
   - Spawned directly by Claude Desktop, Cursor, VS Code, or ChatGPT Desktop.
   - Keeps working even when the AI Nexus desktop window is closed.
2. **Local Streamable HTTP (opt-in)** — `npm run start:http` (`node src/http.ts`)
   - Disabled by default. Enable and generate a Bearer token in **AI Nexus Settings → MCP Access**.
   - Binds strictly to `127.0.0.1` (default port `39120`), enforces constant-time Bearer token auth, Origin allowlist checks, `application/json`, and a 256 KB body limit.
   - For browser clients (ChatGPT Web / Claude Web), put this endpoint behind your own **HTTPS tunnel** (e.g., Cloudflare Tunnel or ngrok) and never expose raw HTTP to the public internet.

## Tools

Read-only (SQLite opened with `{ readOnly: true }` and `PRAGMA query_only = ON`):
1. `list_projects` — List allowlisted projects.
2. `get_project_context` — Read objective, background, and instructions for one allowlisted project.
3. `search_memory` — Search Shared Memory (when enabled in allowlist).
4. `search_knowledge` — Search Knowledge Library (when enabled in allowlist).
5. `list_handoffs` — List project handoffs (defaults to `approved` only).
6. `get_handoff` — Read one handoff package belonging to an allowlisted project.

Controlled write (opt-in only):
7. `create_handoff` — Submit a handoff package (PRD/design/next action) into AI Nexus's **`pending` approval queue** (`mcp_handoffs`). Requires **both** `allowHandoffWrite: true` and the target project in `allowedProjectIds`. Never overwrites project context directly—the user reviews and approves or rejects it inside AI Nexus Settings.

## Security Guarantees

- **Deny-by-default:** Missing/corrupt `mcp-allowlist.json` denies all access.
- **No API keys:** Never queries `ai_connections` or OS Credential Manager / Keychain.
- **Redaction & bounds:** Masks common token patterns (`sk-...`, `sk-ant-...`, `AIza...`, `ghp_...`, `xox...`, `AKIA...`) and caps output sizes.
- **Audit log:** Every tool call and HTTP auth/origin rejection is appended to `mcp-audit.log.jsonl` (without logging Bearer tokens or raw secrets).

## Environment Overrides & CLI Flags

- `AI_NEXUS_DB_PATH` / `--db <path>`
- `AI_NEXUS_ALLOWLIST_PATH` / `--allowlist <path>`
- `AI_NEXUS_AUDIT_LOG_PATH` / `--audit-log <path>`
- `AI_NEXUS_HTTP_CONFIG_PATH` / `--http-config <path>`
- `AI_NEXUS_MCP_PORT` / `--port <1024-65535>`
