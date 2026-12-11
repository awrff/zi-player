import { invoke } from "@tauri-apps/api/core";

let baseUrl = "";

export async function initializeCacheMedia(): Promise<void> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 40; attempt += 1) {
    try {
      baseUrl = await invoke<string>("media_base");
      return;
    } catch (error) {
      lastError = error;
      if (attempt < 39) await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
  throw lastError;
}

export function coverSource(cover: string): string {
  if (!baseUrl) return cover;
  const name = cover.startsWith("cache:covers/") ? cover.slice("cache:covers/".length) : legacyCoverName(cover);
  if (!name) return cover;
  return `${baseUrl}/covers/${encodeURIComponent(name)}`;
}

function legacyCoverName(cover: string): string | undefined {
  if (!/^(?:asset:\/\/localhost|https?:\/\/asset\.localhost)\//i.test(cover)) return;
  try {
    const path = decodeURIComponent(new URL(cover).pathname).replace(/\\/g, "/");
    return /\/covers\/([^/]+)$/i.exec(path)?.[1];
  } catch {
    return undefined;
  }
}
