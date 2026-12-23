# AI Nexus

**Connect Knowledge. Empower Every AI.**

AI Nexus is an open-source, local-first desktop workspace that organizes your projects, memory, and reference knowledge in SQLite and lets you selectively share context across AI tools — with no mandatory AI Nexus server or account.

- **Website:** [https://ai-nexus-website.netlify.app/](https://ai-nexus-website.netlify.app/)
- **Latest Release (Windows x64):** [Download v0.3.1 (`.exe` / `.msi`)](https://github.com/veyorastudio1-ship-it-AI/ai-nexus-project/releases/tag/v0.3.1)
- **MCP Server:** [`packages/nexus-mcp`](packages/nexus-mcp/README.md) (read-only STDIO & opt-in local HTTP)
- **License:** [Apache-2.0](LICENSE)

---

## At a Glance

| Item | Details |
|---|---|
| Category | Local-first AI workspace, context management & MCP server |
| Platform | Windows 10/11 (`x64`, signed NSIS `.exe` and `.msi` installers) |
| Tech Stack | Tauri 2, React 19, TypeScript, SQLite, Node.js `>=22.5` (for `nexus-mcp`) |
| Current Release | `v0.3.1` (includes signed in-app auto-updater) |
| Data Storage | Local SQLite database on your device (no mandatory cloud) |
| License | Apache License 2.0 |
| Creator | D. Khairul Amar ([AUTHORS.md](AUTHORS.md)) |

---

## Download & Install (Windows)

1. Open the [latest GitHub Release (`v0.3.1`)](https://github.com/veyorastudio1-ship-it-AI/ai-nexus-project/releases/latest).
2. Download `AI.Nexus_0.3.1_x64-setup.exe` (recommended) or `AI.Nexus_0.3.1_x64_en-US.msi`.
3. Install and launch **AI Nexus**.

Future versions include **signed 1-click in-app updates** powered by `tauri-plugin-updater` and a signed `latest.json` release manifest, so you do not need to reinstall manually after `v0.3.0+`.

---

## Core Features

### Plugin Hub & MCP Server (`nexus-mcp`)
Dedicated **Plugin** sidebar hub to connect AI Nexus with MCP-compatible clients such as **Claude Desktop**, **Cursor**, and **VS Code**, plus quick handoff prompt copying for browser-based AI tools.

The bundled zero-dependency [`nexus-mcp`](packages/nexus-mcp/README.md) server supports:
- **Local STDIO (default)** — read-only SQLite access (`PRAGMA query_only = ON`) with a deny-by-default project allowlist (`mcp-allowlist.json`).
- **Pending Handoff Queue** — external AI clients can submit structured handoffs via `create_handoff`, which wait in a `pending` queue until you explicitly approve or reject them inside AI Nexus (never overwrites project context directly).
- **Append-Only Audit Log** — local `mcp-audit.log.jsonl` records allowed and denied MCP requests.
- **Opt-In Local Streamable HTTP & OAuth 2.1** — disabled by default; binds strictly to `127.0.0.1` with constant-time Bearer token auth, Origin allowlist, zero-dependency local OAuth 2.1 (`PKCE S256` + DCR), and a 1-click ChatGPT Web launcher (`packages/nexus-mcp/scripts/start-chatgpt-mcp.cmd`). See the [ChatGPT Web setup guide](packages/nexus-mcp/README.md#connect-to-chatgpt-web-free-local-oauth-21).

### AI Playground
Work with connected AI providers through a unified workspace.

### Project Hub & Project Context
Organize projects and store objectives, background information, and instructions to reduce repeated context preparation.

### Shared Memory
Maintain reusable facts, preferences, decisions, and information across projects and AI conversations.

### Knowledge Library
Organize reference materials, technical documentation, notes, and other knowledge for future use.

### AI Connections
Manage AI provider connections and configuration locally.

### AI Bridge
Prepare structured context packages to transfer work between different AI platforms manually or through approved MCP handoffs.

### Project Import
Import existing project information, review extracted context, and selectively organize it into Project Context.

### Signed Auto-Updater
Checks signed GitHub Release manifests (`latest.json`) and supports 1-click verified download, installation, and restart directly inside the app.

---

## Design Principles

1. **Local-first** — User data is primarily managed locally.
2. **User-controlled** — Users decide what information is stored and what context is shared.
3. **AI-agnostic** — AI Nexus is not designed to depend on a single AI provider.
4. **No mandatory central server** — Core local functionality does not require an AI Nexus account or server.
5. **Transparency** — AI provider usage, API costs, and third-party requirements are not hidden.
6. **Privacy-conscious** — Data is not transmitted without user awareness and authorization.
7. **Non-destructive** — Project information and user knowledge are handled carefully to prevent unintended data loss.

---

## FAQ

**Does AI Nexus require an account or cloud server?**
No. Core features run locally on your Windows PC using SQLite, with no mandatory AI Nexus account or server.

**Does `nexus-mcp` expose my API keys or private projects?**
No. `nexus-mcp` is deny-by-default: it only exposes projects explicitly added to your allowlist, never returns API keys, and routes writes through a manual pending approval queue.

**Is AI Nexus free and open source?**
Yes. AI Nexus is licensed under the Apache License 2.0. You only pay third-party AI providers if you choose to connect your own API keys.

**Which AI tools work with AI Nexus?**
Any AI provider configured in AI Connections, local MCP clients (Claude Desktop, Cursor, VS Code) via `nexus-mcp` STDIO, **ChatGPT Web** via free local OAuth 2.1 + Cloudflare Quick Tunnel ([setup guide](packages/nexus-mcp/README.md#connect-to-chatgpt-web-free-local-oauth-21)), and any browser AI via AI Bridge / Quick Handoff Prompt copying.

---

## Documentation

User documentation is available in [`docs/user-guide/`](docs/user-guide/).

| Guide | Description |
|---|---|
| [Quick Start](docs/user-guide/quick-start.md) | Get started with AI Nexus |
| [User Guide](docs/user-guide/user-guide.md) | Understand the application and its features |
| [Practical Workflows](docs/user-guide/practical-workflows.md) | Learn how to use AI Nexus in real scenarios |
| [FAQ & Troubleshooting](docs/user-guide/faq-troubleshooting.md) | Common questions and troubleshooting steps |

Additional technical documentation:
- [Architecture](docs/architecture.md)
- [Security Baseline](docs/security-baseline.md)
- [MCP Server (`nexus-mcp`)](packages/nexus-mcp/README.md)

---

## Development

### Prerequisites (Windows)

- Node.js LTS and npm (`>=22.5.0` for `packages/nexus-mcp`)
- Rust stable toolchain
- Microsoft C++ Build Tools (MSVC)
- WebView2 Runtime

See the official Tauri prerequisites:
https://v2.tauri.app/start/prerequisites/

### Run AI Nexus locally

```powershell
git clone https://github.com/veyorastudio1-ship-it-AI/ai-nexus-project.git
cd ai-nexus-project/apps/desktop
npm install
npm run tauri dev
```

### Build

```powershell
cd apps/desktop
npm run tauri build
```

The first Rust build may take several minutes while dependencies are downloaded and compiled.

---

## Repository Structure

```text
ai-nexus-project/
├── apps/
│   └── desktop/        Desktop application (Tauri 2 + React + TypeScript)
├── packages/
│   └── nexus-mcp/      Zero-dependency MCP server (STDIO + opt-in local HTTP)
├── docs/               Architecture, security, and user documentation
├── AUTHORS.md          Project attribution
├── CONTRIBUTING.md     Contribution guidelines
├── NOTICE              Original project notice
├── LICENSE             Apache License 2.0
└── README.md
```

---

## Roadmap

### Completed (`v0.3.1`)
- Local-first desktop workspace (AI Playground, Project Hub, Shared Memory, Knowledge Library, AI Bridge, Project Import)
- Dedicated **Plugin** hub page in sidebar
- Zero-dependency `nexus-mcp` server (read-only STDIO, pending handoff approval queue, audit log, opt-in local HTTP + local OAuth 2.1 PKCE/DCR for ChatGPT Web)
- Signed Tauri 2 auto-updater with GitHub Releases `latest.json`

### Planned
- Publish `nexus-mcp` to npm and the Official MCP Registry
- Website SEO/GEO metadata update (`sitemap.xml`, `robots.txt`, `llms.txt`, JSON-LD)
- Expanded validation with external MCP clients and broader platform support
- In-app 1-click ChatGPT Web / OAuth tunnel control button (v0.4.0, no terminal required)
- Optional future considerations: live SQLite encryption (SQLCipher) and Windows OV/EV code signing

Roadmap priorities may change as development progresses and community feedback is received.

---

## Founder & Original Creator

**D. Khairul Amar**

AI Nexus was conceived, initiated, and originally developed by D. Khairul Amar.
See [AUTHORS.md](AUTHORS.md) for project attribution.

---

## Contributing

Contributions, bug reports, feedback, and suggestions are welcome.
Please read [CONTRIBUTING.md](CONTRIBUTING.md) before submitting changes.

---

## License

AI Nexus is licensed under the **Apache License 2.0**.
See [LICENSE](LICENSE) for the full license text.

---

**AI Nexus — Connect Knowledge. Empower Every AI.**

[![AI Nexus MCP server](https://glama.ai/mcp/servers/veyorastudio1-ship-it-AI/ai-nexus-project/badges/score.svg)](https://glama.ai/mcp/servers/veyorastudio1-ship-it-AI/ai-nexus-project)
