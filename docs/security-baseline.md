# Security Baseline

These are design requirements, not a claim that the scaffold is already security-audited.

- Deny access by default.
- Keep data local unless the user explicitly configures an integration.
- Never hardcode API keys or credentials.
- Store secrets using the operating system's secure credential facilities when implemented.
- Validate all paths and inputs crossing the desktop/native boundary.
- Restrict Tauri capabilities to the minimum required.
- Start MCP exposure with read-only operations.
- Show the user which connector is requesting which data.
- Provide a way to revoke connector permissions.
- Keep local audit records for permission changes and data access where feasible.
- Document every outbound network request.
- Add automated tests before implementing write-capable tools.

Before a public stable release, perform dependency review, threat modeling, and an independent security review.
