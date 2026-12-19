import type { AIConnection } from "./database";
import { hasApiKey } from "./secureStorage";
import { sendAIRequest, type AIResponse, type AIMessage } from "./ai";
import { getProviderPreset } from "./providers";

export interface AIRouterRequest {
  prompt?: string;
  messages?: AIMessage[];
  systemPrompt?: string;
  connectionId?: string;
}

export async function routeAIRequest(
  request: AIRouterRequest,
  connections: AIConnection[]
): Promise<AIResponse> {
  let connection: AIConnection | undefined;

  if (request.connectionId) {
    connection = connections.find(
      (item) => item.id === request.connectionId
    );

    if (!connection) {
      throw new Error("AI connection not found.");
    }
  } else {
    const activeConnections = connections.filter(
      (item) => item.is_active === 1
    );

    if (activeConnections.length === 0) {
      throw new Error("No active AI connection.");
    }

    if (activeConnections.length > 1) {
      throw new Error(
        "Multiple AI connections are active. Please select one."
      );
    }

    connection = activeConnections[0];
  }

  const preset = getProviderPreset(connection.provider);
  const resolvedBaseUrl =
    connection.base_url?.trim() || preset.defaultBaseUrl;

  if (!resolvedBaseUrl) {
    throw new Error("AI connection Base URL is missing.");
  }

  if (!connection.model?.trim()) {
    throw new Error("AI connection model is missing.");
  }

  if (preset.requiresApiKey) {
    const keyExists = await hasApiKey(connection.id);
    if (!keyExists) {
      throw new Error("API Key is not saved for this connection.");
    }
  }

  return sendAIRequest({
    connectionId: connection.id,
    provider: connection.provider,
    baseUrl: resolvedBaseUrl,
    model: connection.model,
    prompt: request.prompt,
    messages: request.messages,
    systemPrompt: request.systemPrompt,
  });
}
