# AI Nexus — Complete User Guide

## 1. Overview

AI Nexus is a local-first desktop application designed to help users organize project context, reusable information, knowledge, and interactions across different AI assistants.

AI Nexus is not tied to a single AI provider. It gives users a structured workspace to manage information and maintain continuity between AI tools.

### Core Concepts

- **AI Connections** — Connect AI providers using their API configurations.
- **AI Playground** — Interact with connected AI providers and test prompts.
- **Project Hub** — Organize work into individual projects.
- **Project Context** — Store objectives, background information, and project instructions.
- **Project Import** — Import text-based files and review extracted information.
- **AI Bridge** — Manually transfer context between AI assistants.
- **Shared Memory** — Store reusable information.
- **Knowledge Library** — Organize reference knowledge.

---

## 2. AI Connections

### Purpose

AI Connections allows you to configure AI providers so they can be used inside AI Nexus.

### How to Use

1. Open **AI Connections**.
2. Add a new connection.
3. Enter the provider configuration.
4. Enter the required API key and connection details.
5. Save the connection.
6. Use the configured connection in AI Playground.

### Important Notes

- You are responsible for obtaining your API key from the AI provider.
- API usage may incur costs charged by the provider.
- Keep your API keys private.
- AI Nexus does not require you to use a single AI provider.

---

## 3. AI Playground

### Purpose

AI Playground provides a workspace for interacting with your configured AI connection.

It is useful for testing prompts, asking questions, and evaluating AI responses.

### How to Use

1. Open **AI Playground**.
2. Select an available AI connection.
3. Enter your prompt.
4. Submit your message.
5. Review the response.

### Example

Prompt:

> Help me create a structured plan for developing a desktop application.

You can use AI Playground to experiment with prompts before using the results in your actual project.

### Tips

- Be specific about your objective.
- Provide relevant background.
- Clearly explain the expected output.
- Refine your prompt when the response is not satisfactory.

---

## 4. Project Hub

### Purpose

Project Hub provides a dedicated workspace for organizing individual projects.

Instead of keeping project information scattered across different AI conversations, you can maintain a central project record.

### How to Create a Project

1. Open **Project Hub**.
2. Create a new project.
3. Enter the project name.
4. Add a project description.
5. Open the project.

### When to Use Projects

Projects are useful for:

- Software development.
- Research.
- Writing.
- Planning.
- Business ideas.
- Long-term tasks.
- Any activity that requires ongoing context.

Each project should represent a clear objective or area of work.

---

## 5. Project Context

### Purpose

Project Context stores important information about a project so that you can reuse it when working with AI assistants.

Project Context contains three primary sections.

### Objective

Describe what the project is trying to achieve.

Example:

> Build a local-first desktop application that helps users manage knowledge and maintain context across multiple AI tools.

### Background

Describe relevant information such as:

- Project history.
- Existing decisions.
- Current implementation.
- Important technical details.
- Relevant challenges.

Example:

> The application is built with Tauri, React, and TypeScript. It is designed to operate locally and should remain independent of any specific AI provider.

### Instructions

Define how AI assistants should work on the project.

Example:

> Do not modify existing features without a clear reason. Inspect the relevant source code before making changes. Provide instructions one step at a time and avoid assumptions.

### How to Save Project Context

1. Open a project in Project Hub.
2. Locate the Project Context section.
3. Enter your Objective.
4. Enter your Background.
5. Enter your Instructions.
6. Save your changes.

Keep this information updated when the project changes.

---

## 6. Project Import

### Purpose

Project Import allows you to bring existing text-based files into your project and review potentially useful context.

It can help when you have existing notes, project documentation, technical files, or previous AI conversations saved as files.

### Supported File Types

The current import implementation supports:

- TXT
- Markdown
- JSON
- JavaScript
- TypeScript
- TSX
- JSX
- CSS
- Python
- HTML
- SQL

### How to Import

1. Open the relevant project in Project Hub.
2. Open the Project Import feature.
3. Paste text or select a supported file.
4. Review the imported content.
5. Review the extracted context candidates.
6. Confirm the information you want to keep.
7. Preview the resulting Project Context.
8. Finish the review to apply confirmed information.

### Review Before Saving

Imported information is not automatically treated as confirmed project context.

Review the candidates carefully. Confirm only information that is relevant and accurate.

This helps prevent outdated, incorrect, or irrelevant information from being added to your project.

### EXAMPLE PROMPT FOR COMPILING AN ENTIRE DISCUSSION INTO FILE :
### Example: Prepare a Universal Project Handoff Document with Another AI

You can use any AI assistant, such as Gemini, ChatGPT, Claude, or another AI, to prepare a project handoff document before importing project information into AI Nexus.

The source AI does not need to know about AI Nexus. You only need to ask it to organize the available project conversation history and accessible files into a structured Markdown document.

The handoff document helps another AI assistant understand the project background, decisions, requirements, current progress, and next steps without having to reconstruct everything from the beginning.

The output filename is flexible. Choose a descriptive filename that matches your project or personal preference. For example, `AI_NEXUS_HANDOFF.md` is only a suggested filename, not a required standard.

#### 1. Ask the Source AI to Prepare the Handoff

Copy the following universal prompt into the AI assistant where you previously discussed your project.

**Universal Project Handoff Prompt**

```text
I want you to prepare a comprehensive project handoff document based on the project conversation history and files you can actually access.

The purpose is to help another AI assistant continue this project without losing important context, repeating completed work, misunderstanding previous decisions, or introducing unnecessary changes.

Create a complete, self-contained Markdown document with the following sections:

1. PROJECT OVERVIEW
   - Project name
   - Main objective and purpose
   - Problem being solved
   - Intended users or audience
   - Expected outcomes

2. PROJECT BACKGROUND
   - Relevant history and origin
   - Important context
   - Previous approaches or attempts
   - Reasons behind important decisions

3. SCOPE AND REQUIREMENTS
   - Current project scope
   - Functional requirements
   - Non-functional requirements
   - Priorities
   - Explicitly excluded features or activities

4. CONFIRMED DECISIONS
   - Decisions explicitly agreed upon
   - Reasons for those decisions, when known
   - Alternatives considered and rejected
   - Decisions that must not be changed without approval

5. CONSTRAINTS AND RULES
   - Technical, operational, financial, or other limitations
   - User preferences and working rules
   - Things that must be preserved
   - Actions or approaches to avoid

6. TECHNICAL OR PROJECT STRUCTURE
   Include relevant details depending on the project type:
   - Technologies, tools, platforms, and versions
   - Architecture, components, and integrations
   - Folder and file structure, when accessible
   - Database, APIs, configurations, and dependencies
   - Important documents, assets, and resources
   - For non-software projects, describe the equivalent structure and resources.

7. IMPLEMENTATION AND CHANGE HISTORY
   - Important work already performed
   - Features, deliverables, or components implemented
   - Significant changes and modifications
   - Important commands, procedures, or workflows
   - Relevant commits or milestones, when known

8. CURRENT PROJECT STATUS
   Separate information into:
   - Completed
   - In progress
   - Not started
   - Blocked or awaiting a decision

9. TESTING AND VERIFICATION
   - What has actually been tested
   - Test results and evidence available
   - What has been confirmed to work
   - What remains untested or unverified
   - Known limitations

10. PENDING TASKS
    - Remaining tasks
    - Priorities and dependencies
    - Unresolved questions
    - Issues that need attention

11. KNOWN ISSUES AND RISKS
    - Existing bugs or problems
    - Potential risks
    - Previous failed attempts
    - Areas requiring caution
    - Possible consequences of changing existing implementations

12. NEXT STEPS
    - Recommended immediate next action
    - Subsequent tasks
    - Suggested implementation sequence
    - Dependencies or prerequisites

13. INSTRUCTIONS FOR THE NEXT AI ASSISTANT
    - Explain the project before proposing changes.
    - Preserve confirmed decisions and existing working implementations.
    - Do not repeat completed tasks unless verification is necessary.
    - Do not invent project details, progress, test results, or file contents.
    - Inspect relevant files before recommending or making code changes.
    - Ask for clarification when essential information is missing.
    - Distinguish facts, assumptions, and recommendations.
    - Follow the user's established working preferences.
    - Do not expand the project scope without approval.

ACCURACY AND DOCUMENTATION RULES:

- Use only information available in the conversation history and files you can actually access.
- Never fabricate missing information or claim to have inspected inaccessible files.
- Clearly distinguish confirmed facts, user decisions, assumptions, suggestions, and unknown information.
- Preserve important names, dates, paths, commands, settings, technical details, and terminology.
- Do not describe planned features as completed.
- Do not describe untested functionality as verified.
- If information is missing, explicitly mark it as "Unknown", "Not provided", or "Not verified".
- Consolidate repeated information without losing important details.
- Keep the document organized, readable, and sufficiently detailed for another AI to continue the work.
- Do not unnecessarily shorten important technical or historical context.

OUTPUT REQUIREMENTS:

- Return the complete Markdown document.
- Use clear headings, lists, and tables where appropriate.
- Choose a descriptive filename appropriate for this project. The filename is flexible and is not required to follow any fixed naming convention.
- If file creation is supported, provide the document as a downloadable .md file.
- Otherwise, provide the complete Markdown content so I can save it myself.

Before finalizing, check that the handoff is self-contained and that completed work, current work, pending tasks, and next steps are clearly distinguished.
```

Save the generated Markdown document to your computer.

#### 2. Import the Handoff into AI Nexus

1. Open the relevant project in **Project Hub**.
2. Open **Project Import**.
3. Select the generated `.md` file or paste its contents.
4. Review the extracted information.
5. Confirm only information that is accurate and relevant.
6. Preview the resulting Project Context, then finish the review.

#### 3. Continue the Project with AI Bridge

1. Open **AI Bridge** and create a new transfer.
2. Enter the transfer title and objective.
3. Add relevant context, instructions, constraints, progress, and next action.
4. Generate and copy the transfer package.
5. Paste it into a new conversation with your destination AI assistant.
6. Ask the destination AI to continue the project using the supplied context.

#### Important Notes

- A handoff document transfers project information and context, not the actual source code, local files, or other project assets.
- If the destination AI needs to inspect or modify source files, provide the relevant files or repository access separately.
- Review the handoff document for accuracy and remove passwords, API keys, private information, or other sensitive data before sharing it.
- The source AI does not need to understand or integrate with AI Nexus. It only needs to produce a structured project handoff document.
- AI Nexus does not automatically synchronize conversations between AI providers. The handoff and transfer process is controlled by the user.

---

## 7. AI Bridge

### Purpose

AI Bridge helps you transfer project information between AI assistants.

For example, you can continue working with one AI and then move to another AI without manually reconstructing all the project details.

### Transfer Package

A transfer package can contain:

- Title
- Objective
- Context
- Instructions
- Constraints
- Progress
- Next Action

### How to Use AI Bridge

1. Open **AI Bridge**.
2. Create a new transfer.
3. Enter a title for the transfer.
4. Add the project objective.
5. Add relevant context.
6. Include instructions and constraints.
7. Describe current progress.
8. Define the next action.
9. Generate the transfer package.
10. Copy the generated content.
11. Open your destination AI assistant.
12. Paste the package into the new conversation.

### Example Use Case

You have been working on a project with one AI assistant.

You want to continue the same work using another AI assistant.

Instead of starting from scratch:

1. Summarize your current project state using AI Bridge.
2. Generate the transfer package.
3. Copy it.
4. Paste it into the new AI conversation.
5. Continue from the supplied context.

### Important

AI Bridge is a manual transfer tool.

It does not automatically synchronize conversations or send information between AI platforms. You control the transfer process and decide what information to share.

---

## 8. Shared Memory

### Purpose

Shared Memory provides a space for managing information that may be useful across different tasks or projects.

Unlike project-specific context, reusable information may be relevant in multiple situations.

### What to Store

Examples include:

- General preferences.
- Reusable instructions.
- Important notes.
- Common working principles.
- Information that is not limited to one project.

### Recommended Practice

Keep shared information concise and meaningful.

Avoid storing duplicate, outdated, or overly project-specific information when it belongs in Project Context instead.

---

## 9. Knowledge Library

### Purpose

Knowledge Library provides a place to organize useful knowledge and reference information.

It can be used to keep information that you may want to revisit rather than repeatedly searching for or rewriting it.

### Examples

- Technical references.
- Research notes.
- Documentation summaries.
- Learning materials.
- Useful concepts.
- General reference information.

### Recommended Practice

Organize knowledge so it is easy to understand and retrieve.

Use descriptive titles and keep the information focused on a single subject whenever possible.

---

## 10. Choosing the Right Feature

| Feature | Use it when |
|---|---|
| AI Connections | You want to configure an AI provider |
| AI Playground | You want to interact with an AI or test prompts |
| Project Hub | You want to organize a specific project |
| Project Context | You want to preserve project objectives, background, and instructions |
| Project Import | You want to import and review existing project information |
| AI Bridge | You want to transfer context between AI assistants |
| Shared Memory | You want to manage reusable information |
| Knowledge Library | You want to organize reference knowledge |

---

## 11. Data Handling and User Control

AI Nexus is designed around local-first usage and user control.

Users should understand the following:

- Keep API keys private.
- Review information before sharing it with an AI provider.
- Use AI Bridge to control what context is transferred.
- Review imported information before confirming it.
- Keep important project context updated.
- Avoid including confidential information in prompts unless you understand the destination provider's data policies.

When you send a prompt through an AI provider, the information you submit is sent to that provider for processing. Review the provider's privacy and data handling policies separately.

---

## 12. Best Practices

### Keep Project Context Updated

Update the objective, background, and instructions when important project changes occur.

### Use Clear Instructions

Tell AI assistants what they should do, what they should avoid, and how you want their responses structured.

### Separate Projects

Avoid mixing unrelated work into the same project.

### Review Imported Information

Confirm imported information carefully before applying it.

### Use AI Bridge Before Switching Assistants

Prepare a transfer package containing the current progress and next action.

### Organize Reusable Knowledge

Use Shared Memory and Knowledge Library to keep useful information organized.

---

## 13. Recommended Workflow

A practical workflow for using AI Nexus:

1. Configure an AI provider through AI Connections.
2. Test it through AI Playground.
3. Create a project in Project Hub.
4. Define its Objective, Background, and Instructions.
5. Import existing project information when needed.
6. Review and confirm relevant imported context.
7. Work with your preferred AI assistant.
8. Update project information as the work progresses.
9. Use AI Bridge when switching AI assistants.
10. Store reusable knowledge separately from project-specific context.

---

## 14. Summary

AI Nexus helps you organize information around your projects and AI interactions.

Its primary purpose is to give you a structured, user-controlled environment for managing context, knowledge, and continuity across different AI tools.

You do not need to use every feature at once.

Start with AI Connections, AI Playground, and Project Hub. As your projects grow, introduce Project Import, AI Bridge, Shared Memory, and Knowledge Library into your workflow.
