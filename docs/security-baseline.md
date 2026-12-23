# Security Baseline

## Current Safeguards (`v0.4.0`)

The following baseline controls are implemented and covered by automated checks:

- **Deny-by-default MCP access** — missing or malformed `mcp-allowlist.json` denies all access.
- **Read-only SQLite by default** — MCP read tools open `ai_nexus.db` with `{ readOnly: true }` and `PRAGMA query_only = ON`.
- **Parameterized SQL queries** — all SQL operations in `packages/nexus-mcp/src/db.ts` use bound parameters (`?`).
- **Controlled handoff writes** — `create_handoff` requires both `allowHandoffWrite: true` and an allowlisted `projectId`, writes only to the `pending` approval queue (`mcp_handoffs`), and never overwrites `project_contexts` directly.
- **Secret redaction & safe audit logging** — known API token patterns are redacted before returning content or writing to `mcp-audit.log.jsonl`, and control/newline characters are stripped from log fields.
- **Opt-in local HTTP hardening** — disabled by default; binds strictly to loopback (`127.0.0.1`), requires a 32+ character Bearer token checked via `crypto.timingSafeEqual`, validates `Origin` and loopback `Host` headers, enforces `Content-Type: application/json`, caps request bodies at 256 KB, and omits permission flags from unauthenticated `/health`.
- **OS keyring & signed updates** — provider API keys are stored via the OS credential store (not hardcoded or exposed via MCP), and app updates verify signatures against the embedded Tauri updater public key.

## Design Requirements

- Deny access by default.
- Keep data local unless the user explicitly configures an integration.
- Never hardcode API keys or credentials.
- Store secrets using the operating system's secure credential facilities.
- Validate all paths and inputs crossing the desktop/native boundary.
- Restrict Tauri capabilities to the minimum required.
- Start MCP exposure with read-only operations and require explicit approval for writes.
- Show the user which connector is requesting which data.
- Provide a way to revoke connector permissions.
- Keep local audit records for permission changes and data access where feasible.
- Document every outbound network request.
- Maintain automated tests before expanding write-capable tools.

## Remaining Items Before Enterprise / Full Public Hardening

- Live database encryption at rest (e.g., SQLCipher migration).
- Windows OV/EV code signing certificate (to remove SmartScreen warnings).
- Automated dependency review, formal threat modeling, and an independent external security review.
