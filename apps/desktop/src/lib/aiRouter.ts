import type { AIConnection } from "./database";
import { getApiKey, hasApiKey } from "./secureStorage";
import { sendAIRequest, type AIResponse, type AIMessage } from "./ai";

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

  if (!connection.base_url?.trim()) {
    throw new Error("AI connection Base URL is missing.");
  }

  if (!connection.model?.trim()) {
    throw new Error("AI connection model is missing.");
  }

  const keyExists = await hasApiKey(connection.id);

  if (!keyExists) {
    throw new Error("API Key is not saved for this connection.");
  }

  const apiKey = await getApiKey(connection.id);

  return sendAIRequest({
    baseUrl: connection.base_url,
    apiKey,
    model: connection.model,
    prompt: request.prompt,
    messages: request.messages,
    systemPrompt: request.systemPrompt,
  });
}
