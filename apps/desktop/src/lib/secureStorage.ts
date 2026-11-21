import { invoke } from "@tauri-apps/api/core";

export async function saveApiKey(
  connectionId: string,
  apiKey: string
): Promise<void> {
  return invoke("save_api_key", {
    connectionId,
    apiKey,
  });
}

export async function getApiKey(
  connectionId: string
): Promise<string> {
  return invoke("get_api_key", {
    connectionId,
  });
}

export async function deleteApiKey(
  connectionId: string
): Promise<void> {
  return invoke("delete_api_key", {
    connectionId,
  });
}

export async function hasApiKey(
  connectionId: string
): Promise<boolean> {
  return invoke("has_api_key", {
    connectionId,
  });
}