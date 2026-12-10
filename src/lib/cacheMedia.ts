import { invoke } from "@tauri-apps/api/core";

let baseUrl = "";

export async function initializeCacheMedia(): Promise<void> {
  baseUrl = await invoke<string>("media_base");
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
