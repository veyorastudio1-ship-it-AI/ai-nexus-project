# FAQ & Troubleshooting

Common questions and solutions for AI Nexus users.

## Frequently Asked Questions

### Do I need an API key to use AI Nexus?

AI Nexus can be explored without connecting an AI provider. However, an API key is required when connecting directly to an AI provider to use its AI capabilities.

### Is AI Nexus tied to a specific AI provider?

No. AI Nexus is designed to be AI-agnostic. Users can connect supported AI providers without being locked into a single AI ecosystem.

### Does AI Nexus automatically send my project context to AI providers?

No. Project Context is stored within AI Nexus. You decide when and what context to use or transfer to an AI provider.

### What is the difference between Project Context and AI Bridge?

- **Project Context:** Stores a project's objective, background, and instructions.
- **AI Bridge:** Creates a structured context package for manually transferring information between AI assistants.

AI Bridge does not automatically synchronize conversations between AI services.

### What is the difference between Shared Memory and Project Context?

- **Shared Memory:** Reusable information that may be useful across different projects.
- **Project Context:** Information specifically associated with one project.

### What is the Knowledge Library used for?

Knowledge Library is intended for storing and organizing reusable reference materials that you may need during your AI-assisted work.

### Can AI Nexus import existing project files?

Yes. Project Import supports text-based files such as TXT, Markdown, JSON, JavaScript, TypeScript, JSX, TSX, CSS, Python, HTML, and SQL.

Imported content is reviewed before being applied to Project Context.

### Does importing a file execute its contents?

No. Project Import is intended to read and process supported text content, not execute imported files.

### Does AI Nexus automatically save everything extracted from imported files?

No. Import candidates require review. Only information you confirm should be applied to Project Context.

---

## Troubleshooting

### AI provider connection fails

1. Check your internet connection.
2. Verify the API key.
3. Check the provider's Base URL and model configuration.
4. Confirm the provider's service is available.
5. Try testing the connection again.

### Invalid API key

1. Check whether the key was copied correctly.
2. Verify that the key is still active with the provider.
3. Confirm that the key belongs to the correct provider.
4. Replace it if necessary.

Never share your API key in screenshots, logs, or public issue reports.

### AI Playground does not return a response

1. Confirm that an AI provider is configured.
2. Check that the correct connection or model is selected.
3. Verify that your prompt is not empty.
4. Check whether the provider is experiencing an outage.
5. Retry after resolving the connection issue.

### AI request returns an error

The issue may be related to the provider, model availability, API permissions, endpoint configuration, or request limits.

Check the provider's error message and account status before retrying.

### Project Context changes are missing

1. Return to the project.
2. Check the Objective, Background, and Instructions fields.
3. Save your changes.
4. Reopen the project and confirm the saved content.

### Project Import does not accept my file

Check the following:

- The file extension is supported.
- The file contains readable text.
- The file is within the configured size limit.
- The file is not empty or binary.

The default import file-size limit is 50 MB and can be adjusted in Settings.

### Project Import does not extract everything

Import extraction is intended to identify useful project information. It may not recognize every detail in a document.

Review the extracted candidates carefully and manually add missing information to Project Context when needed.

### Imported information is not appearing in Project Context

Make sure you:

1. Complete the import review.
2. Confirm the information you want to keep.
3. Review the Project Context preview.
4. Finish the review and apply the confirmed information.

Unconfirmed information should not be treated as saved project context.

### AI Bridge transfer does not continue my conversation automatically

AI Bridge is a manual transfer tool.

1. Generate your transfer package.
2. Copy the package.
3. Open the destination AI assistant.
4. Paste the context into its conversation.
5. Continue your work.

AI Nexus does not automatically synchronize conversations between AI services.

---

## Data and Privacy

AI Nexus is designed around local-first and user-controlled data handling.

However, when you submit prompts or context to an external AI provider, that provider processes the information according to its own policies and terms.

Before sending information externally:

- Review the content you intend to share.
- Avoid sending confidential information unless you understand the provider's data policies.
- Protect your API keys.
- Remove sensitive information from screenshots and issue reports.

---

## If the Problem Persists

When reporting a problem, include:

- AI Nexus version
- Feature where the problem occurred
- Steps to reproduce the issue
- Expected behavior
- Actual behavior
- Exact error message, if available

Do not include API keys, passwords, private credentials, or sensitive project information in bug reports.

