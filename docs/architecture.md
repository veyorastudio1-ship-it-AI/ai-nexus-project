# AI Nexus — Initial Architecture

## Goals

- Windows-first desktop experience.
- Local-first data ownership.
- No mandatory AI Nexus cloud account or hosted backend.
- Integrations are modular and opt-in.
- Cross-platform expansion without coupling the core data model to Windows UI code.

## Planned components

### Desktop shell (`apps/desktop`)

Tauri desktop shell with a React user interface. The shell is responsible for presenting local settings and invoking narrowly scoped native capabilities.

### Nexus Core (`packages/nexus-core`, planned)

Owns the domain model for memories, documents, collections, tags, and provenance. It should not depend on any particular AI vendor.

### Local storage (planned)

SQLite is the proposed local database. Files should be stored in a managed local directory, with metadata in SQLite. Encryption-at-rest and backup behavior must be designed before sensitive data is stored.

### Permission layer (`packages/nexus-permissions`, planned)

Each connector receives only explicitly granted capabilities. Default access is denied. Permissions should be revocable and auditable.

### MCP server (`packages/nexus-mcp`, planned)

Expose a small, documented set of tools/resources to MCP-compatible clients. Start with read-only access. Any write capability must require explicit user authorization and clear confirmation.

### Connectors (`packages/nexus-connectors`, planned)

Each AI platform gets a separate adapter based only on that platform's documented and supported integration method. Compatibility must be verified individually; no universal compatibility is assumed.

## Data flow

1. The user imports or creates information in the local app.
2. Nexus Core stores it locally.
3. The user grants a connector access to selected collections or items.
4. A compatible AI client requests permitted context through the connector.
5. Nexus checks permissions and returns only the authorized data.
6. Access events are recorded locally where practical.

## Explicit non-goals

- Silently reading consumer AI chat histories.
- Bypassing vendor access controls or terms.
- Sending user data to a central AI Nexus server by default.
- Treating an AI consumer subscription as equivalent to API access.
