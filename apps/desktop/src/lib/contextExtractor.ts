
export type ContextCategory =
  | "objective"
  | "background"
  | "instruction"
  | "decision"
  | "requirement"
  | "constraint"
  | "progress"
  | "pending_task"
  | "issue_risk"
  | "next_action"
  | "technical_context";

export type ExtractionStatus =
  | "needs_review"
  | "confirmed"
  | "rejected";

export interface ContextCandidate {
  id: string;
  category: ContextCategory;
  content: string;
  source: string;
  status: ExtractionStatus;
}

interface ExtractionRule {
  category: ContextCategory;
  patterns: RegExp[];
}

const EXTRACTION_RULES: ExtractionRule[] = [
  {
    category: "constraint",
    patterns: [
      /\b(must not|cannot|can't|without|restricted|limitation|constraint)\b/i,
      /\b(limit|not allowed|prohibited)\b/i,
      /\b(tidak boleh|tidak dapat|tanpa|batasan|dibatasi|dilarang)\b/i,
    ],
  },
  {
    category: "issue_risk",
    patterns: [
      /\b(issue|bug|error|risk|problem|failure|warning)\b/i,
      /\b(masalah|kendala|kesalahan|risiko|gagal)\b/i,
    ],
  },
  {
    category: "pending_task",
    patterns: [
      /\b(todo|pending|not yet|remaining|unfinished|still needs)\b/i,
      /\b(belum|tertunda|masih perlu|belum selesai|belum diuji)\b/i,
    ],
  },
  {
    category: "next_action",
    patterns: [
      /\b(next step|next action|should now|continue by|proceed with)\b/i,
      /\b(langkah selanjutnya|tindakan berikutnya|lanjutkan dengan)\b/i,
    ],
  },
  {
    category: "decision",
    patterns: [
      /\b(decided|decision|we chose|chosen approach|will use)\b/i,
      /\b(keputusan|diputuskan|memilih|dipilih|akan menggunakan)\b/i,
    ],
  },
  {
    category: "objective",
    patterns: [
      /\b(goal|objective|aim|purpose|target)\b/i,
      /\b(tujuan|sasaran|target utama)\b/i,
    ],
  },
  {
    category: "progress",
    patterns: [
      /\b(completed|finished|implemented|passed|working|done)\b/i,
      /\b(selesai|berhasil|sudah dibuat|sudah diterapkan|lulus pengujian)\b/i,
    ],
  },
  {
    category: "requirement",
    patterns: [
      /\b(must|must have|required|requirement|needs to)\b/i,
      /\b(harus|wajib|persyaratan|dibutuhkan)\b/i,
    ],
  },
  {
    category: "technical_context",
    patterns: [
      /\b(typescript|javascript|react|sqlite|database|api|architecture|framework|library|component|function)\b/i,
      /\b(kode|arsitektur|basis data|komponen|fungsi|framework)\b/i,
    ],
  },
];

const LABEL_MAP: Record<string, ContextCategory | null> = {
  objective: "objective",
  "project objective": "objective",
  background: "background",

  instruction: "instruction",
  instructions: "instruction",

  decision: "decision",
  decisions: "decision",

  requirement: "requirement",
  requirements: "requirement",

  constraint: "constraint",
  constraints: "constraint",

  progress: "progress",

  "pending task": "pending_task",
  "pending tasks": "pending_task",

  issue: "issue_risk",
  issues: "issue_risk",
  risk: "issue_risk",
  risks: "issue_risk",
  "issue / risk": "issue_risk",
  "issues / risks": "issue_risk",

  "next action": "next_action",
  "next actions": "next_action",

  "technical context": "technical_context",
  "project context": "technical_context",

  // Section boundaries / metadata
  project: null,
};

function createCandidateId(): string {
  return globalThis.crypto?.randomUUID?.() ??
    `candidate-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function removeMarkdownFormatting(line: string): string {
  return line
    .replace(/^\s{0,3}#{1,6}\s+/, "")
    .replace(/^\s*[-*+]\s+/, "")
    .replace(/^\s*\d+[.)]\s+/, "")
    .replace(/^>\s?/, "")
    .replace(/\*\*(.*?)\*\*/g, "$1")
    .replace(/\*(.*?)\*/g, "$1")
    .replace(/__(.*?)__/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .trim();
}

function looksLikeCode(line: string): boolean {
  const codePatterns = [
    /^\s*(import|export|const|let|var|return|function|class|interface|type)\b/,
    /^\s*[{}[\];]+\s*$/,
    /^\s*<\/?[a-z][^>]*>\s*$/i,
    /^\s*(if|else|for|while|switch|try|catch)\s*\(/,
    /^\s*[\w$.]+\s*=\s*[^=]/,
    /^\s*[\w$.]+\([^)]*\)\s*[;{]?\s*$/,
  ];

  return codePatterns.some((pattern) => pattern.test(line));
}

function classifySentence(sentence: string): ContextCategory | null {
  for (const rule of EXTRACTION_RULES) {
    if (rule.patterns.some((pattern) => pattern.test(sentence))) {
      return rule.category;
    }
  }

  return null;
}

function normalizeLabel(label: string): string {
  return label
    .trim()
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .toLowerCase();
}

function splitSentences(text: string): string[] {
  return text
    .split(/(?<=[.!?])\s+|\n+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length >= 12);
}

export function extractContextCandidates(
  content: string,
  source = "Imported content"
): ContextCandidate[] {
  const normalizedContent = content
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n");

  const candidates: ContextCandidate[] = [];
  const seen = new Set<string>();

  let activeCategory: ContextCategory | null = null;
  // Prevent keyword fallback from classifying content inside metadata-only sections
  // (e.g. BACKGROUND and INSTRUCTIONS) as unrelated categories such as Objective.
  let suppressFallback = false;
  let insideCodeBlock = false;

  function addCandidate(
    category: ContextCategory,
    text: string
  ) {
    const cleaned = removeMarkdownFormatting(text)
      .replace(/^[\s:：-]+/, "")
      .trim();

    if (cleaned.length < 12 || looksLikeCode(cleaned)) {
      return;
    }

    for (const sentence of splitSentences(cleaned)) {
      const duplicateKey = `${category}:${sentence.toLowerCase()}`;

      if (seen.has(duplicateKey)) continue;
      seen.add(duplicateKey);

      candidates.push({
        id: createCandidateId(),
        category,
        content: sentence,
        source,
        status: "needs_review",
      });
    }
  }

  // Recognizes explicit labels, including multiple labels on one line.
  const labelPattern =
    /\b(PROJECT OBJECTIVE|OBJECTIVE|BACKGROUND|INSTRUCTIONS?|DECISIONS?|REQUIREMENTS?|CONSTRAINTS?|PROGRESS|PENDING TASKS?|ISSUES?\s*\/\s*RISKS?|RISKS?|NEXT ACTIONS?|TECHNICAL CONTEXT|PROJECT CONTEXT|PROJECT)\s*[:：]/gi;

  for (const rawLine of normalizedContent.split("\n")) {
    const trimmed = rawLine.trim();

    if (/^```|^~~~/.test(trimmed)) {
      insideCodeBlock = !insideCodeBlock;
      continue;
    }

    if (insideCodeBlock || !trimmed || looksLikeCode(trimmed)) {
      continue;
    }

    const matches = [...trimmed.matchAll(labelPattern)];

    // No explicit label: use active section or keyword fallback.
    if (matches.length === 0) {
      const cleaned = removeMarkdownFormatting(rawLine);

      if (cleaned.length < 12) continue;

      if (activeCategory) {
        addCandidate(activeCategory, cleaned);
      } else if (!suppressFallback) {
        const category = classifySentence(cleaned);
        if (category) {
          addCandidate(category, cleaned);
        }
      }

      continue;
    }

    // Process text before the first label, if present.
    const firstMatch = matches[0];
    const prefix = trimmed.slice(0, firstMatch.index).trim();

    if (prefix.length >= 12) {
      const cleanedPrefix = removeMarkdownFormatting(prefix);

      if (activeCategory) {
        addCandidate(activeCategory, cleanedPrefix);
      } else if (!suppressFallback) {
        const fallbackCategory = classifySentence(cleanedPrefix);
        if (fallbackCategory) {
          addCandidate(fallbackCategory, cleanedPrefix);
        }
      }
    }

    for (let i = 0; i < matches.length; i++) {
      const match = matches[i];
      const label = normalizeLabel(match[1]);
      const category = LABEL_MAP[label] ?? null;

      const contentStart = (match.index ?? 0) + match[0].length;
      const contentEnd =
        i + 1 < matches.length
          ? matches[i + 1].index!
          : trimmed.length;

      const labelContent = trimmed
        .slice(contentStart, contentEnd)
        .trim();

      // PROJECT and INSTRUCTIONS are metadata/section boundaries.
      // BACKGROUND is retained as a reviewable category rather than discarded.
      activeCategory = category;
      suppressFallback = category === null;

      if (category && labelContent) {
        addCandidate(category, labelContent);
      }
    }
  }

  return candidates;
}
