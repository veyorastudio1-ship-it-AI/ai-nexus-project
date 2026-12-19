export interface ProviderPreset {
  id: string;
  label: string;
  defaultBaseUrl: string;
  modelPlaceholder: string;
  requiresApiKey: boolean;
  apiKeyUrl: string | null;
}

export const PROVIDER_PRESETS: ProviderPreset[] = [
  {
    id: "OpenAI Compatible",
    label: "OpenAI Compatible",
    defaultBaseUrl: "",
    modelPlaceholder: "gpt-4o-mini",
    requiresApiKey: true,
    apiKeyUrl: null,
  },
  {
    id: "OpenAI",
    label: "OpenAI",
    defaultBaseUrl: "https://api.openai.com/v1",
    modelPlaceholder: "gpt-4o-mini",
    requiresApiKey: true,
    apiKeyUrl: "https://platform.openai.com/api-keys",
  },
  {
    id: "Anthropic",
    label: "Anthropic",
    defaultBaseUrl: "https://api.anthropic.com/v1",
    modelPlaceholder: "claude-sonnet-4-20250514",
    requiresApiKey: true,
    apiKeyUrl: "https://console.anthropic.com/settings/keys",
  },
  {
    id: "Google AI",
    label: "Google AI",
    defaultBaseUrl: "https://generativelanguage.googleapis.com/v1beta",
    modelPlaceholder: "gemini-2.5-flash",
    requiresApiKey: true,
    apiKeyUrl: "https://aistudio.google.com/apikey",
  },
  {
    id: "Ollama",
    label: "Ollama (Local)",
    defaultBaseUrl: "http://127.0.0.1:11434",
    modelPlaceholder: "llama3.2",
    requiresApiKey: false,
    apiKeyUrl: null,
  },
  {
    id: "Custom",
    label: "Custom Provider",
    defaultBaseUrl: "",
    modelPlaceholder: "model-name",
    requiresApiKey: true,
    apiKeyUrl: null,
  },
];

export function getProviderPreset(provider: string): ProviderPreset {
  return (
    PROVIDER_PRESETS.find(
      (preset) => preset.id.toLowerCase() === provider.trim().toLowerCase()
    ) ?? PROVIDER_PRESETS[0]
  );
}

export function isLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return (
    lower === "localhost" ||
    lower === "127.0.0.1" ||
    lower === "::1" ||
    lower === "[::1]"
  );
}

export function validateProviderBaseUrl(rawUrl: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return "AI provider URL is invalid.";
  }

  if (parsed.username || parsed.password) {
    return "AI provider URL must not contain embedded credentials.";
  }

  if (parsed.protocol === "https:") {
    return null;
  }

  if (parsed.protocol === "http:" && isLoopbackHost(parsed.hostname)) {
    return null;
  }

  return "HTTP is only allowed for local loopback providers (localhost / 127.0.0.1). Use HTTPS for remote providers.";
}
