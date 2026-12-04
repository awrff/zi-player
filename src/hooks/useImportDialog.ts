import { useEffect, useRef, useState } from "react";
import { App } from "antd";
import { importVideo } from "@/lib/importer";
import { importErrorMessage } from "@/lib/importError";
import { native } from "@/lib/native";
import { isSpaceListUrl, isVideoUrl } from "@/lib/parser";
import type { CollectionProbe, ImportTarget } from "@/types";

export function useImportDialog(source: "modal" | "clipboard", onClose: () => void, initialTarget?: ImportTarget) {
  const { message } = App.useApp();
  const [target, setTarget] = useState(initialTarget);
  const [loading, setLoading] = useState(false);
  const [probe, setProbe] = useState<CollectionProbe | null>(null);
  const request = useRef<AbortController | null>(null);

  useEffect(() => () => request.current?.abort(), []);

  const close = () => {
    request.current?.abort();
    onClose();
  };

  const submit = async (rawUrl: string) => {
    if (request.current || probe) return;
    const url = rawUrl.trim();
    if (!isVideoUrl(url) && !isSpaceListUrl(url)) {
      message.error(importErrorMessage({ ok: false, reason: url ? "unsupported-url" : "not-a-url" }, source));
      return;
    }
    if (target?.kind === "new" && !target.name.trim()) {
      message.error("请输入歌单名称");
      return;
    }

    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    try {
      let collection: CollectionProbe | null = null;
      let probeFailed = false;
      try {
        const result = await native.probeVideoCollection(url);
        if (result.kind !== "single") collection = result;
      } catch {
        probeFailed = true;
      }
      if (controller.signal.aborted) return;

      if (collection) {
        setProbe(collection);
        return;
      }

      const result = await (target ? importVideo(url, target) : importVideo(url));
      if (controller.signal.aborted) return;
      if (result.ok) {
        if (probeFailed && !result.reused) message.warning("未能识别选集，已按单个视频导入");
        message.success(result.reused
          ? "已将资料库中的歌曲加入歌单"
          : source === "clipboard" ? "已开始从剪贴板导入" : "已开始导入");
        close();
      } else if (result.reason === "duplicate") {
        message.warning(importErrorMessage(result, source));
      } else {
        message.error(importErrorMessage(result, source));
      }
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setLoading(false);
    }
  };

  return { target, setTarget, loading, probe, setProbe, submit, close };
}
