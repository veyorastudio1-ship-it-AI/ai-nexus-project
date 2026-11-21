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
