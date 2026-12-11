import type { Native } from "./native";
import type { CollectionProbe, ImportProgressEvent, VideoMeta } from "@/types";
import type { AppUpdate, CacheSettings } from "./native";
import { extractVideoId, isSpaceListUrl, parseSpaceList } from "./parser";
import { silentWavDataUri } from "./silentWav";

/** Control surface exposed to Playwright via `window.__nativeMock`. */
export interface NativeMockControls {
  clipboard: string;
  hidden: boolean;
  showHandler: (() => void) | null;
  fixtures: Record<string, VideoMeta>;
  resolveDelay: number;
  downloadDelay: number;
  downloadGate: Promise<void> | null;
  deletedSongIds: string[];
  deleteCacheError: string | null;
  /** Collection probe responses keyed by video id, space URL, or raw URL. */
  probeFixtures: Record<string, CollectionProbe>;
  probeDelay: number;
  /** When set, probeVideoCollection rejects with this message. */
  probeError: string | null;
  update: AppUpdate | null;
  cacheDirectory: string | null;
  cacheGate: Promise<void> | null;
  cacheError: string | null;
  cacheMoves: number;
  settingsHandler: (() => void) | null;
  openedCacheDirectory: string | null;
  emitShow(): void;
  reset(): void;
}

declare global {
  interface Window {
    __nativeMock?: NativeMockControls;
    /** Set by Playwright before load to simulate a clipboard value on open. */
    __preSetClipboard?: string;
    /** Set by Playwright before load to simulate an available app update. */
    __preSetUpdate?: AppUpdate;
  }
}

function coverDataUri(id: string, hue: number): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320">
  <rect width="320" height="320" fill="hsl(${hue},70%,55%)"/>
  <text x="160" y="170" font-family="sans-serif" font-size="40" fill="white" text-anchor="middle">${id}</text>
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function makeFixture(id: string, index: number): VideoMeta {
  return {
    id,
    url: `https://www.bilibili.com/video/${id}`,
    title: `Sample video ${index}`,
    uploader: `Uploader ${index}`,
    duration: 180 + index * 37,
    cover: coverDataUri(id, index * 67),
  };
}

function ensureControls(): NativeMockControls {
  if (!window.__nativeMock) {
    const fixtures: Record<string, VideoMeta> = {};
    ["BV1xx411c7mD", "BV1xx411c7mE", "BV1xx411c7mF"].forEach((id, i) => {
      fixtures[id] = makeFixture(id, i + 1);
    });

    window.__nativeMock = {
      clipboard: window.__preSetClipboard ?? "",
      hidden: false,
      showHandler: null,
        fixtures,
        resolveDelay: 50,
        downloadDelay: 30,
        downloadGate: null,
        deletedSongIds: [],
        deleteCacheError: null,
        probeFixtures: {},
        probeDelay: 30,
        probeError: null,
        update: window.__preSetUpdate ?? null,
        cacheDirectory: null,
        cacheGate: null,
        cacheError: null,
        cacheMoves: 0,
        settingsHandler: null,
        openedCacheDirectory: null,
        emitShow() {
          window.__nativeMock?.showHandler?.();
        },
        reset() {
          const controls = window.__nativeMock!;
          controls.clipboard = "";
          controls.hidden = false;
          controls.showHandler = null;
          controls.resolveDelay = 50;
          controls.downloadDelay = 30;
          controls.downloadGate = null;
          controls.deletedSongIds = [];
          controls.deleteCacheError = null;
          controls.probeFixtures = {};
          controls.probeDelay = 30;
          controls.probeError = null;
          controls.update = null;
          controls.cacheDirectory = null;
          controls.cacheGate = null;
          controls.cacheError = null;
          controls.cacheMoves = 0;
          controls.settingsHandler = null;
          controls.openedCacheDirectory = null;
        },
    };
  }
  return window.__nativeMock;
}

const mockDefaultDirectory = "C:\\ZI Player";
const readMockCache = (): CacheSettings => ({
  directory: localStorage.getItem("mock-cache-directory") ?? mockDefaultDirectory,
  defaultDirectory: mockDefaultDirectory,
  warning: null,
});

export const mockNative: Native = {
  isTauri: false,

  async resolveVideo(url: string): Promise<VideoMeta> {
    const controls = ensureControls();
    const id = extractVideoId(url);
    if (!id) throw new Error(`Not a supported video URL: ${url}`);
    const fixture = controls.fixtures[id] ?? makeFixture(id, Object.keys(controls.fixtures).length + 1);
    // Small artificial delay so loading states are observable in tests.
    await new Promise((r) => setTimeout(r, controls.resolveDelay));
    return fixture;
  },

  async probeVideoCollection(url: string): Promise<CollectionProbe> {
    const controls = ensureControls();
    await new Promise((r) => setTimeout(r, controls.probeDelay));
    if (controls.probeError) throw new Error(controls.probeError);
    const probeKey = extractVideoId(url) ?? (isSpaceListUrl(url) ? parseSpaceList(url)?.url : null) ?? url;
    return (
      controls.probeFixtures[probeKey] ?? { kind: "single", title: probeKey, episodes: [] }
    );
  },

  async downloadAudio(_id: string, _url?: string, _durationSecs?: number): Promise<string> {
    const controls = ensureControls();
    if (controls.downloadGate) await controls.downloadGate;
    else await new Promise((r) => setTimeout(r, controls.downloadDelay));
    return silentWavDataUri();
  },

  async audioUrl(path: string): Promise<string> {
    // In mock mode there is no real audio to decode; pass the path through.
    return path;
  },

  async deleteSongCache(id: string): Promise<void> {
    const controls = ensureControls();
    controls.deletedSongIds.push(id);
    if (controls.deleteCacheError) throw new Error(controls.deleteCacheError);
  },

  async fetchCover(id: string): Promise<string> {
    await new Promise((r) => setTimeout(r, 20));
    return coverDataUri(id, 200);
  },

  async checkSidecars(): Promise<string[]> {
    return [];
  },

  async cancelImport(_id: string): Promise<void> {},

  onImportProgress(_cb: (progress: ImportProgressEvent) => void): () => void {
    // Mock/e2e runs rely on the queue's fallback progress timers.
    return () => {};
  },

  async readClipboard(): Promise<string> {
    return ensureControls().clipboard;
  },

  async hideWindow(): Promise<void> {
    ensureControls().hidden = true;
  },

  onWindowShow(cb: () => void): () => void {
    ensureControls().showHandler = cb;
    return () => {
      if (window.__nativeMock) window.__nativeMock.showHandler = null;
    };
  },

  onTaskbarCommand(): () => void {
    return () => {};
  },

  async setTaskbarTransport(): Promise<void> {},
  async getCacheSettings() { return readMockCache(); },
  async openCacheDirectory() { ensureControls().openedCacheDirectory = readMockCache().directory; },
  async pickCacheDirectory() { return ensureControls().cacheDirectory; },
  async migrateCache(directory, onProgress) {
    const controls = ensureControls();
    controls.cacheMoves++;
    onProgress({ stage: "preparing" });
    onProgress({ stage: "copying", copiedBytes: 512, totalBytes: 1024 });
    await controls.cacheGate;
    if (controls.cacheError) throw new Error(controls.cacheError);
    onProgress({ stage: "switching" });
    localStorage.setItem("mock-cache-directory", directory ?? mockDefaultDirectory);
    return readMockCache();
  },
  async getFloatOnClose() { return localStorage.getItem("mock-float-on-close") === "true"; },
  async setFloatOnClose(enabled) { localStorage.setItem("mock-float-on-close", String(enabled)); },
  onOpenSettings(callback) {
    const controls = ensureControls();
    controls.settingsHandler = callback;
    return () => { controls.settingsHandler = null; };
  },


  async checkUpdate() {
    return ensureControls().update;
  },

  async downloadUpdate() {},

  async installDownloaded() {},

  async relaunch() {},
};
