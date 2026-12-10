import { useCallback, useEffect, useRef, useState } from "react";
import { App as AntApp } from "antd";
import { withPausedImports } from "@/lib/importQueue";
import { native, type CacheMigrationProgress, type CacheSettings } from "@/lib/native";

const CLIPBOARD_KEY = "zi-player-clipboard-detection";
const errorMessage = (error: unknown) => error instanceof Error ? error.message : String(error);

export function useSettings() {
  const { message, modal } = AntApp.useApp();
  const [open, setOpen] = useState(false);
  const [cache, setCache] = useState<CacheSettings>();
  const [floatOnClose, setFloatOnClose] = useState<boolean>();
  const [savingFloat, setSavingFloat] = useState(false);
  const [clipboard, setClipboard] = useState(() => localStorage.getItem(CLIPBOARD_KEY) !== "false");
  const [progress, setProgress] = useState<CacheMigrationProgress>();
  const [migrationError, setMigrationError] = useState<string>();
  const [loadError, setLoadError] = useState(false);
  const [picking, setPicking] = useState(false);
  const running = useRef(false);
  const openSettings = useCallback(() => setOpen(true), []);
  const closeSettings = useCallback(() => setOpen(false), []);

  useEffect(() => native.onOpenSettings(openSettings), [openSettings]);

  const load = useCallback(async () => {
    setLoadError(false);
    const [cacheResult, floatResult] = await Promise.allSettled([
      native.getCacheSettings(),
      native.getFloatOnClose(),
    ]);
    if (cacheResult.status === "fulfilled" && !running.current) setCache(cacheResult.value);
    if (floatResult.status === "fulfilled") setFloatOnClose(floatResult.value);
    setLoadError(cacheResult.status === "rejected" || floatResult.status === "rejected");
  }, []);

  useEffect(() => {
    if (open) void load();
  }, [open, load]);

  const migrate = async (directory: string | null) => {
    if (running.current) return;
    running.current = true;
    setProgress({ stage: "waiting" });
    setMigrationError(undefined);
    try {
      const result = await withPausedImports(() => native.migrateCache(directory, setProgress));
      setCache(result);
      if (result.warning) message.warning("缓存目录已更新，仍有旧缓存待清理");
      else if (result.directory !== cache?.directory) message.success("缓存目录已更新");
    } catch (error) {
      const detail = errorMessage(error);
      setMigrationError(detail);
      message.error(detail);
    } finally {
      running.current = false;
      setProgress(undefined);
    }
  };

  const confirmMigration = (directory: string | null) => {
    const target = directory ?? cache?.defaultDirectory;
    if (running.current || !target || target === cache?.directory) return;
    modal.confirm({
      title: "迁移缓存目录",
      content: <><p>音频和封面将迁移到以下目录。迁移期间可以继续播放歌曲。</p>
        <p className="settings-path">{target}</p></>,
      okText: "开始迁移",
      cancelText: "取消",
      onOk: () => { void migrate(directory); },
    });
  };

  const chooseCache = async () => {
    if (!cache || picking || running.current) return;
    setPicking(true);
    try {
      const directory = await native.pickCacheDirectory();
      if (directory) confirmMigration(directory);
    } catch (error) {
      message.error(errorMessage(error));
    } finally {
      setPicking(false);
    }
  };

  const changeFloat = async (enabled: boolean) => {
    setSavingFloat(true);
    try {
      await native.setFloatOnClose(enabled);
      setFloatOnClose(enabled);
    } catch (error) {
      message.error(errorMessage(error));
    } finally {
      setSavingFloat(false);
    }
  };

  return {
    open, openSettings, closeSettings, cache, progress, migrationError, loadError, load, picking,
    chooseCache,
    openCacheDirectory() {
      void native.openCacheDirectory().catch((error) => message.error(errorMessage(error)));
    },
    restoreCache: () => confirmMigration(null),
    floatOnClose, savingFloat, changeFloat, clipboard,
    changeClipboard(enabled: boolean) {
      try {
        localStorage.setItem(CLIPBOARD_KEY, String(enabled));
        setClipboard(enabled);
      } catch (error) {
        message.error(errorMessage(error));
      }
    },
  };
}
