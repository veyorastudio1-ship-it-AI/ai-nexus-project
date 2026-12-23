# AI Nexus — Architecture (`v0.4.0`)

## Goals

- Windows-first desktop experience.
- Local-first data ownership with no mandatory AI Nexus cloud account or backend.
- Modular, opt-in integrations controlled by the user.
- Cross-platform-friendly data model decoupled from provider-specific logic.

## Implemented Components (`v0.4.0`)

### Desktop Application (`apps/desktop`)
Tauri 2 desktop shell with a React 19 + TypeScript user interface. Provides:
- **Project Hub & Project Context** — objectives, background, and reusable instructions per project.
- **Shared Memory & Knowledge Library** — reusable facts, notes, and technical references.
- **AI Playground & AI Connections** — unified local workspace for user-configured AI providers (API keys stored via OS keyring, outbound requests routed through Rust backend proxy).
- **AI Bridge & Project Import** — structured context packages for moving work across AI tools.
- **Plugin Hub** — dedicated sidebar page for configuring MCP clients (`Claude Desktop`, `Cursor`, `VS Code`, local HTTP), launching **ChatGPT Web Quick Connect (1-click)** in the background (manages a local `cloudflared` Quick Tunnel + bundled `nexus-mcp/dist/http.js` with clean shutdown on app exit), copying Quick Handoff Prompts for browser AI tools, managing the project allowlist, reviewing pending handoffs, and inspecting local audit logs.
- **Signed Auto-Updater** — verifies signed GitHub Release manifests (`latest.json`) via `tauri-plugin-updater` and `tauri-plugin-process`.

### Local Storage (SQLite)
Local SQLite database (`ai_nexus.db`) stored inside the OS app data directory (`%APPDATA%\org.ainexus.desktop\` on Windows). Configured with `PRAGMA journal_mode = WAL` and `busy_timeout` so the MCP server can safely access the database even when the desktop window is closed.

### Permission & Audit Layer
Deny-by-default permissions persisted in `mcp-allowlist.json`:
- Explicit project allowlist (`allowedProjectIds`).
- Separate opt-in flags for Shared Memory, Knowledge Library, and Handoff Writes (`allowHandoffWrite`).
- Append-only local audit log (`mcp-audit.log.jsonl`) recording transport, client, tool, outcome, and redacted summary with automatic size rotation.

### MCP Server (`packages/nexus-mcp`)
Zero-dependency Node.js (`>=22.5.0`) MCP server packaged as `ai-nexus-mcp` (source in `src/*.ts`, built to `dist/*.js` via `npm run build`). Supports:
- **Local STDIO (default)** — spawned directly by MCP clients (`Claude Desktop`, `Cursor`, `VS Code`). Continues working when the AI Nexus desktop window is closed.
- **Local Streamable HTTP & OAuth 2.1 (opt-in)** — disabled by default; binds strictly to `127.0.0.1` (default port `39120`), enforces constant-time Bearer token authentication, `Origin` allowlist, strict `Host` validation (loopback or configured `--public-url` hostname), `application/json`, and a 256 KB body limit. Includes zero-dependency local **OAuth 2.1 (`PKCE S256` + RFC 7591 DCR + RFC 9728/8414 discovery)** in `src/oauth.ts` so browser clients like ChatGPT Web can connect through a user-owned HTTPS tunnel with zero hosted AI Nexus server.
- **Read-only tools** — `list_projects`, `get_project_context`, `search_memory`, `search_knowledge`, `list_handoffs`, and `get_handoff` open SQLite with `{ readOnly: true }` and `PRAGMA query_only = ON`.
- **Controlled write tool** — `create_handoff` writes only to the `mcp_handoffs` **`pending` approval queue** and never overwrites `project_contexts` directly.

## Future / Planned Modular Refactors

- **`packages/nexus-core` (planned)** — extract shared domain models out of `apps/desktop`.
- **`packages/nexus-permissions` (planned)** — extract shared permission/allowlist policy module across desktop and MCP server.
- **`packages/nexus-connectors` (planned)** — standalone documented adapters for additional AI platforms.
- **Encryption-at-rest for SQLite (planned)** — evaluate SQLCipher migration for full database file encryption.
- **Windows OV/EV code signing (planned)** — removes SmartScreen warnings on first install.

## Data Flow

1. The user creates or imports project context, memory, or knowledge inside **AI Nexus**.
2. Data is stored locally in `ai_nexus.db` (SQLite WAL).
3. The user explicitly enables selected projects and capabilities in **Plugin → Izin** (`mcp-allowlist.json`).
4. An MCP client calls `packages/nexus-mcp` (`STDIO` or opt-in local `HTTP`) — works even when the AI Nexus desktop window is closed.
5. `nexus-mcp` checks the allowlist, executes parameterized SQL queries, redacts known token patterns, returns only permitted data, and appends a sanitized entry to `mcp-audit.log.jsonl`.
6. Any `create_handoff` submission lands in the `pending` queue (`mcp_handoffs`) until the user explicitly approves or rejects it inside AI Nexus.

## Explicit Non-Goals

- Silently reading consumer AI chat histories.
- Bypassing vendor access controls or terms.
- Sending user data to a central AI Nexus server by default.
- Treating a consumer AI web subscription as equivalent to API access.
