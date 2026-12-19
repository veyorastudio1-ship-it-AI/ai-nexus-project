import { invoke } from "@tauri-apps/api/core";
import { validateProviderBaseUrl } from "./providers";

export type AIMessageRole = "system" | "user" | "assistant";

export interface AIMessage {
  role: AIMessageRole;
  content: string;
}

export interface AIRequest {
  connectionId: string;
  provider: string;
  baseUrl: string;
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
  const urlError = validateProviderBaseUrl(request.baseUrl);
  if (urlError) {
    throw new Error(urlError);
  }

  const conversationMessages: AIMessage[] = request.messages
    ? [...request.messages]
    : request.prompt
      ? [{ role: "user", content: request.prompt }]
      : [];

  if (conversationMessages.length === 0) {
    throw new Error("AI request requires a prompt or conversation messages.");
  }

  return invoke<AIResponse>("send_ai_request", {
    payload: {
      connectionId: request.connectionId,
      provider: request.provider,
      baseUrl: request.baseUrl.trim(),
      model: request.model.trim(),
      messages: conversationMessages,
      systemPrompt: request.systemPrompt,
    },
  });
}

export async function testAIConnection(params: {
  connectionId: string;
  provider: string;
  baseUrl: string;
  model: string;
}): Promise<AIResponse> {
  const urlError = validateProviderBaseUrl(params.baseUrl);
  if (urlError) {
    throw new Error(urlError);
  }

  return invoke<AIResponse>("test_ai_connection", {
    connectionId: params.connectionId,
    provider: params.provider,
    baseUrl: params.baseUrl.trim(),
    model: params.model.trim(),
  });
}
