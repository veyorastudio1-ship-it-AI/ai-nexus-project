# AI Nexus

**Connect Knowledge. Empower Every AI.**

AI Nexus is an open-source, local-first desktop application that helps users organize their knowledge, manage project context, and selectively provide relevant information to AI tools.

AI Nexus is designed to be AI-agnostic, user-controlled, and practical. It gives users a central place to manage context and reuse it across AI interactions without depending on a mandatory AI Nexus server or account.

---

## Founder & Original Creator

**D. Khairul Amar**

AI Nexus was conceived, initiated, and originally developed by D. Khairul Amar.

See [AUTHORS.md](AUTHORS.md) for project attribution.

---

## Project Status

AI Nexus is an actively developed Windows-first desktop application.

Core features have been implemented, and the project is progressing through validation, documentation, and release preparation.

The project is open source and intended to evolve through community feedback and contributions.

---

## Core Features

### AI Playground
Work with connected AI providers through a unified workspace.

### Project Hub
Organize projects and maintain project-specific information in one place.

### Project Context
Store and manage project objectives, background information, and instructions to reduce repeated context preparation.

### Shared Memory
Maintain reusable facts, preferences, decisions, and information that may be relevant across projects and AI conversations.

### Knowledge Library
Organize reference materials, technical documentation, notes, and other knowledge for future use.

### AI Connections
Manage AI provider connections and their configuration.

### AI Bridge
Prepare structured context packages to transfer work manually between different AI tools. AI Bridge helps continue a task across AI platforms without requiring an automated integration between them.

### Project Import
Import existing project information, review extracted context, and selectively organize information into Project Context.

---

## Design Principles

1. **Local-first** — User data is primarily managed locally.
2. **User-controlled** — Users decide what information is stored and what context is shared.
3. **AI-agnostic** — AI Nexus is not designed to depend on a single AI provider.
4. **No mandatory central server** — Core local functionality should not require an AI Nexus account or server.
5. **Transparency** — AI provider usage, API costs, and third-party requirements should not be hidden.
6. **Privacy-conscious** — Data should not be transmitted without user awareness and authorization.
7. **Non-destructive** — Project information and user knowledge should be handled carefully to reduce unintended data loss.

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

---

## Development

### Prerequisites (Windows)

- Node.js LTS and npm
- Rust stable toolchain
- Microsoft C++ Build Tools (MSVC)
- WebView2 Runtime

See the official Tauri prerequisites:

https://v2.tauri.app/start/prerequisites/

### Run AI Nexus locally

Clone the repository:

```powershell
git clone https://github.com/veyorastudio1-ship-it-AI/ai-nexus-project.git
cd ai-nexus/apps/desktop
npm install
npm run tauri dev
```

Replace `YOUR-USERNAME` with the repository owner's GitHub username.

### Build

To build the Windows application:

```powershell
cd apps/desktop
npm run tauri build
```

The first Rust build may take several minutes while dependencies are downloaded and compiled.

---

## Repository Structure

```text
ai-nexus/
├── apps/
│   └── desktop/       Desktop application (Tauri + React + TypeScript)
├── packages/          Shared packages
├── docs/             Architecture, security, and user documentation
├── AUTHORS.md        Project attribution
├── CONTRIBUTING.md   Contribution guidelines
├── NOTICE           Original project notice
├── LICENSE          Apache License 2.0
└── README.md
```

---

## Roadmap

AI Nexus is evolving toward a more complete local-first knowledge and AI context management platform.

Future development may include:

- Further stability, reliability, and usability improvements
- Expanded testing and validation
- Improved knowledge and context management
- Additional AI provider support
- Broader platform support
- Community-driven feature development

Roadmap priorities may change as development progresses and community feedback is received.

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