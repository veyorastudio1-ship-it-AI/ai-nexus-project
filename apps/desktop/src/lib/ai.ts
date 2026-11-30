export type AIMessageRole = "system" | "user" | "assistant";

export interface AIMessage {
  role: AIMessageRole;
  content: string;
}

export interface AIRequest {
  baseUrl: string;
  apiKey: string;
  model: string;
  prompt?: string;
  messages?: AIMessage[];
  systemPrompt?: string;
}

export interface AIResponse {
  content: string;
  model: string;
}

export async function sendAIRequest(
  request: AIRequest
): Promise<AIResponse> {
  let parsedUrl: URL;

try {
  parsedUrl = new URL(request.baseUrl.trim());
} catch {
  throw new Error("AI provider URL is invalid.");
}

if (!["https:", "http:"].includes(parsedUrl.protocol)) {
  throw new Error("AI provider URL must use HTTP or HTTPS.");
}

const baseUrl = parsedUrl.toString().replace(/\/+$/, "");

  const conversationMessages: AIMessage[] = request.messages
    ? [...request.messages]
    : request.prompt
      ? [{ role: "user", content: request.prompt }]
      : [];

  if (conversationMessages.length === 0) {
    throw new Error("AI request requires a prompt or conversation messages.");
  }

  const messages: AIMessage[] = [
    ...(request.systemPrompt
      ? [{ role: "system" as const, content: request.systemPrompt }]
      : []),
    ...conversationMessages,
  ];

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${request.apiKey}`,
    },
    body: JSON.stringify({
      model: request.model,
      messages,
      temperature: 0.7,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`AI API Error (${response.status}): ${errorText}`);
  }

  const data = await response.json();

  return {
    content: data.choices?.[0]?.message?.content ?? "",
    model: data.model ?? request.model,
  };
}