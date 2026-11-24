# AI Nexus

**Connect Knowledge. Empower Every AI.**

AI Nexus is an open-source, local-first desktop application designed to let people manage their own knowledge and selectively share it with compatible AI clients.

## Project identity

- **Founder & Original Creator:** D. Khairul Amar
- **Project:** AI Nexus
- **Initial platform:** Windows
- **Distribution:** Open source
- **Architecture:** Local-first; no mandatory central server

## Project status

This repository is an initial foundation scaffold. It is not yet a complete AI connector and does not currently connect to ChatGPT, Claude, Gemini, or other AI services.

## Principles

1. User data stays under the user's control.
2. Local functionality should not require an account on an AI Nexus server.
3. AI integrations must use documented, user-authorized interfaces.
4. Each connector must clearly declare what data it can access.
5. Provider API usage, hosting, and other third-party charges are never hidden.
6. Never collect or transmit user data without explicit consent.

## Repository layout

```text
apps/desktop/       Windows-first desktop application (Tauri + React)
packages/           Shared packages (future Nexus Core, MCP, permissions)
docs/               Architecture and security decisions
AUTHORS.md          Project attribution
CONTRIBUTING.md     Contribution guide
LICENSE             Apache License 2.0
```

## Development prerequisites (Windows)

Install:

- Node.js LTS and npm
- Rust stable toolchain
- Microsoft C++ Build Tools (MSVC)
- WebView2 Runtime (usually present on supported Windows installations)

See the official Tauri prerequisites: https://v2.tauri.app/start/prerequisites/

## Run the desktop app

From `apps/desktop`:

```powershell
npm install
npm run tauri dev
```

Build a Windows application bundle:

```powershell
npm run tauri build
```

The first Rust build may take several minutes and download dependencies.

## Create a Git repository

Create an empty public repository named `ai-nexus` under the GitHub account you choose. Then, from this folder:

```powershell
git init
git add .
git commit -m "chore: establish AI Nexus open-source foundation"
git branch -M main
git remote add origin https://github.com/YOUR-USERNAME/ai-nexus.git
git push -u origin main
```

Replace `YOUR-USERNAME` with the GitHub account that will own the repository.

## Using AI Nexus Context Builder

AI Nexus Context Builder allows you to selectively provide additional information to an AI during a conversation. You can control which context sources are included in your request.

### Context Sources

- **Project Context** — Provides project-specific objectives, background, and instructions.
- **Shared Memory** — Provides stored memories, facts, preferences, and decisions that may be useful across conversations or projects.
- **Knowledge Library** — Provides reference materials, documentation, technical notes, specifications, and other stored knowledge.
- **System Prompt** — Allows you to provide additional instructions directly.

### Shared Memory vs. Knowledge Library

Shared Memory and Knowledge Library serve different purposes:

- **Shared Memory** is intended for information you want an AI to remember and use as context, such as preferences, decisions, important facts, or recurring requirements.
- **Knowledge Library** is intended for reference material, such as documentation, guides, technical information, specifications, and source materials.

### Using Context Toggles

The **Use Shared Memory** and **Use Knowledge Library** options control whether their respective content is included in the AI request.

You can enable either option independently or enable both at the same time. Enabling both is supported and intended when your task requires both stored context and reference information.

| Shared Memory | Knowledge Library | Recommended use |
|---|---|---|
| OFF | OFF | General questions or tasks that do not require stored information |
| ON | OFF | Tasks requiring stored preferences, facts, or previous decisions |
| OFF | ON | Tasks requiring documentation or reference materials |
| ON | ON | Complex projects, coding tasks, or work requiring both previous context and documentation |

When both options are enabled, AI Nexus combines the selected context sources into the request sent to the selected AI. They complement each other and are not mutually exclusive.

### Important Considerations

- Enabling a context source may increase the amount of information sent to the AI.
- Larger context may increase token usage, API costs, or encounter provider context limits.
- Stored information may contain duplicate, outdated, or conflicting content.
- Only enable context sources that are relevant to your current task.
- Review stored information periodically to maintain its accuracy and usefulness.

These options provide control over the information supplied to AI providers. They do not mean that AI Nexus is running multiple AI agents simultaneously.
## Roadmap

- [x] Establish project identity and initial repository structure
- [x] Add initial desktop shell
- [ ] Implement local data store (SQLite)
- [ ] Implement Nexus Core data model
- [ ] Add granular permission model
- [ ] Add MCP server with explicit, read-only tools first
- [ ] Add and test AI-client connectors individually
- [ ] Publish Windows preview build
- [ ] Expand platform support

## License

Licensed under the Apache License, Version 2.0. See [LICENSE](LICENSE).

