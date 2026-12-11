import { expect, it, vi } from "vitest";
import { coverSource, initializeCacheMedia } from "./cacheMedia";

vi.mock("@tauri-apps/api/core", () => ({
  invoke: vi.fn().mockResolvedValue("http://127.0.0.1:9000"),
}));

it("resolves both WebView asset formats and current cache references", async () => {
  await initializeCacheMedia();
  const name = "封面.webp";
  const references = [
    `cache:covers/${name}`,
    `http://asset.localhost/${encodeURIComponent(`C:\\App Data\\covers\\${name}`)}`,
    `asset://localhost/${encodeURIComponent(`/home/demo/data/covers/${name}`)}`,
  ];
  for (const reference of references) {
    expect(coverSource(reference)).toBe(`http://127.0.0.1:9000/covers/${encodeURIComponent(name)}`);
  }
  const remote = "https://example.org/covers/record.webp";
  expect(coverSource(remote)).toBe(remote);
});
