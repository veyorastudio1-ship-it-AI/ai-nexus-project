const SECRET_PATTERNS: RegExp[] = [
  /\bsk-[A-Za-z0-9_-]{20,}\b/g,
  /\bsk-ant-[A-Za-z0-9_-]{20,}\b/g,
  /\bAIza[0-9A-Za-z_-]{30,}\b/g,
  /\bghp_[A-Za-z0-9]{25,}\b/g,
  /\bgithub_pat_[A-Za-z0-9_]{30,}\b/g,
  /\bxox[baprs]-[A-Za-z0-9-]{20,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
];

export function redactPotentialSecrets(text: string): {
  text: string;
  redacted: boolean;
} {
  let result = text;
  let redacted = false;
  for (const pattern of SECRET_PATTERNS) {
    const replaced = result.replace(pattern, "[REDACTED_TOKEN]");
    if (replaced !== result) {
      redacted = true;
      result = replaced;
    }
  }
  return { text: result, redacted };
}

export function truncateText(text: string, maxChars: number): {
  text: string;
  truncated: boolean;
} {
  if (text.length <= maxChars) {
    return { text, truncated: false };
  }
  return {
    text: `${text.slice(0, maxChars)}\n...[truncated]`,
    truncated: true,
  };
}
