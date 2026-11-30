import type { TransferPackage } from "./database";

export function createEmptyTransferPackage(): TransferPackage {
  return {
    title: "",
    objective: "",
    context: "",
    instructions: "",
    constraints: "",
    progress: "",
    next_action: "",
  };
}

export function generateTransferPrompt(
  transfer: TransferPackage
): string {
  return [
    "# AI TRANSFER PACKAGE",
    "",
    "## Title",
    transfer.title.trim() || "Untitled Transfer",
    "",
    "## Objective",
    transfer.objective.trim() || "Not specified",
    "",
    "## Context",
    transfer.context.trim() || "No context provided",
    "",
    "## Instructions",
    transfer.instructions.trim() || "No specific instructions",
    "",
    "## Constraints",
    transfer.constraints.trim() || "No constraints specified",
    "",
    "## Progress / Previous Work",
    transfer.progress.trim() || "No previous progress provided",
    "",
    "## Next Action",
    transfer.next_action.trim() || "Determine the next appropriate step based on the context.",
    "",
    "## Instructions for Receiving AI",
    "Continue the work based on the package above.",
    "Respect the stated instructions and constraints.",
    "Do not repeat completed work unless necessary.",
    "Focus on the specified next action.",
    "If essential information is missing, ask for clarification rather than inventing details.",
  ].join("\n");
}

export function generateTransferMarkdown(
  transfer: TransferPackage
): string {
  return generateTransferPrompt(transfer);
}
