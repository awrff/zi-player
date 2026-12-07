import { useEffect, useRef } from "react";
import { emitTo } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { FLOATING_ACTION, FLOATING_STATE, FLOATING_WINDOW, type FloatingAction, type FloatingState } from "@/lib/floatingPlayback";

export function useFloatingPlayback(enabled: boolean, state: FloatingState, onAction: (action: FloatingAction) => void) {
  const latest = useRef({ state, onAction });
  const lastPublished = useRef<string | undefined>(undefined);
  useEffect(() => {
    latest.current = { state, onAction };
    if (!enabled) return;
    const serialized = JSON.stringify(state);
    if (serialized === lastPublished.current) return;
    lastPublished.current = serialized;
    void emitTo(FLOATING_WINDOW, FLOATING_STATE, state).catch(() => {});
  }, [enabled, state, onAction]);

  useEffect(() => {
    if (!enabled) return;
    let disposed = false;
    const listener = getCurrentWindow().listen<FloatingAction>(FLOATING_ACTION, ({ payload }) => {
      if (disposed) return;
      if (payload.type === "request") {
        void emitTo(FLOATING_WINDOW, FLOATING_STATE, latest.current.state).catch(() => {});
      } else {
        latest.current.onAction(payload);
      }
    });
    void listener.catch(() => {});
    return () => {
      disposed = true;
      void listener.then((unlisten) => unlisten()).catch(() => {});
    };
  }, [enabled]);
}
