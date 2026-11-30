import type { ContextCandidate } from "./contextExtractor";

export interface ProjectContextDraft {
  objective: string;
  background: string;
  instructions: string;
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .replace(/^\s*(?:[-*+]|\d+[.)])\s*/, "")
    .replace(/\s+/g, " ")
    .replace(/[^\p{L}\p{N}\s]/gu, "")
    .trim();
}

function normalizeHeading(value: string): string {
  return value
    .trim()
    .replace(/^#+\s*/, "")
    .replace(/[:：]+$/, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

const sections = [
  { category: "background", heading: "Background" },
  { category: "decision", heading: "Decisions" },
  { category: "requirement", heading: "Requirements" },
  { category: "constraint", heading: "Constraints" },
  { category: "progress", heading: "Progress" },
  { category: "pending_task", heading: "Pending Tasks" },
  { category: "issue_risk", heading: "Issues & Risks" },
  { category: "technical_context", heading: "Technical Context" },
] as const;

const sectionHeadings = [
  ...sections.map((section) => section.heading),
  "Instructions",
  "Next Action",
] as const;

function appendUnique(existing: string, additions: string[]): string {
  const lines = existing.split(/\r?\n/);
  const known = new Set(lines.map(normalizeText).filter(Boolean));

  const unique = additions.filter((item) => {
    const normalized = normalizeText(item);
    if (!normalized || known.has(normalized)) return false;
    known.add(normalized);
    return true;
  });

  if (unique.length === 0) return existing.trim();

  return [...lines, ...unique].join("\n").trim();
}

function appendToSection(
  existing: string,
  heading: string,
  additions: string[]
): string {
  if (additions.length === 0) return existing;

  const lines = existing.split(/\r?\n/);
  const normalizedHeading = normalizeHeading(heading);

  const headingIndex = lines.findIndex(
    (line) => normalizeHeading(line) === normalizedHeading
  );

  const known = new Set(lines.map(normalizeText).filter(Boolean));
  const unique = additions.filter((item) => {
    const normalized = normalizeText(item);
    if (!normalized || known.has(normalized)) return false;
    known.add(normalized);
    return true;
  });

  if (unique.length === 0 && !(headingIndex === -1 && normalizeHeading(heading) === "next action" && additions.length > 0)) return existing.trim();

  if (headingIndex === -1) {
    // Promote exact legacy next-action lines into a labeled section without
    // removing unrelated instruction text.
    const sectionItems = normalizeHeading(heading) === "next action" ? additions : unique;
    const additionKeys = new Set(sectionItems.map(normalizeText));
    const retainedLines = lines.filter((line) => !additionKeys.has(normalizeText(line)));
    const prefix = retainedLines.join("\n").trim();
    const sectionBlock = [
      heading,
      ...sectionItems.map((item) => `- ${item}`),
    ].join("\n");

    return prefix ? `${prefix}\n\n${sectionBlock}` : sectionBlock;
  }

  let sectionEnd = lines.length;

  for (let i = headingIndex + 1; i < lines.length; i++) {
    if (
      sectionHeadings.some(
        (heading) => normalizeHeading(lines[i]) === normalizeHeading(heading)
      )
    ) {
      sectionEnd = i;
      break;
    }
  }

  while (
    sectionEnd > headingIndex + 1 &&
    lines[sectionEnd - 1].trim() === ""
  ) {
    sectionEnd--;
  }

  lines.splice(
    sectionEnd,
    0,
    ...unique.map((item) => `- ${item}`)
  );

  return lines.join("\n").trim();
}

export function mergeConfirmedContext(
  existing: ProjectContextDraft,
  candidates: ContextCandidate[],
  replaceObjective = false
): ProjectContextDraft {
  const confirmed = candidates.filter(
    (candidate) => candidate.status === "confirmed"
  );

  const objectives = confirmed
    .filter((candidate) => candidate.category === "objective")
    .map((candidate) => candidate.content.trim())
    .filter(Boolean);

  const objective = replaceObjective && objectives.length > 0
    ? appendUnique("", objectives)
    : existing.objective.trim() || appendUnique("", objectives);

  const generalInstructions = confirmed
    .filter((candidate) => candidate.category === "instruction")
    .map((candidate) => candidate.content.trim())
    .filter(Boolean);

  let background = existing.background;

  for (const section of sections) {
    const additions = confirmed
      .filter((candidate) => candidate.category === section.category)
      .map((candidate) => candidate.content.trim())
      .filter(Boolean);

    background = appendToSection(
      background,
      section.heading,
      additions
    );
  }

  const nextActions = confirmed
    .filter((candidate) => candidate.category === "next_action")
    .map((candidate) => candidate.content.trim())
    .filter(Boolean);

  const instructionsWithGeneral = appendToSection(
    existing.instructions,
    "Instructions",
    generalInstructions
  );
  const instructions = appendToSection(
    instructionsWithGeneral,
    "Next Action",
    nextActions
  );

  return {
    objective,
    background,
    instructions,
  };
}

