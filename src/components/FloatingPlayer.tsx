import { useEffect, useRef, useState, type PointerEvent } from "react";
import { DoubleLeftOutlined, DoubleRightOutlined, EllipsisOutlined, ExpandOutlined, PauseOutlined, PlayCircleOutlined, StepBackwardOutlined, StepForwardOutlined, UnorderedListOutlined } from "@ant-design/icons";
import { invoke } from "@tauri-apps/api/core";
import { emitTo } from "@tauri-apps/api/event";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { FLOATING_ACTION, FLOATING_HIDDEN, FLOATING_STATE, MAIN_WINDOW, type FloatingAction, type FloatingState } from "@/lib/floatingPlayback";
import { useFloatingWindow } from "@/hooks/useFloatingWindow";
import type { DockEdge, FloatingLayout } from "@/lib/floatingBounds";
import "./FloatingPlayer.css";

function send(action: FloatingAction) {
  return emitTo(MAIN_WINDOW, FLOATING_ACTION, action);
}

export default function FloatingPlayer() {
  const [snapshot, setSnapshot] = useState<FloatingState | null>(null);
  const [layout, setLayout] = useState<FloatingLayout>("strip");
  const [above, setAbove] = useState(false);
  const [edge, setEdge] = useState<DockEdge | null>(null);
  const [error, setError] = useState("");
  const host = useFloatingWindow();
  const root = useRef<HTMLElement>(null);
  const listButton = useRef<HTMLButtonElement>(null);
  const hovered = useRef(false);
  const busy = useRef(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const layoutRef = useRef(layout);
  const edgeRef = useRef(edge);
  const focusList = useRef(false);
  layoutRef.current = layout;
  edgeRef.current = edge;

  const changeLayout = async (next: FloatingLayout) => {
    if (busy.current || layoutRef.current === next) return;
    busy.current = true;
    try {
      setAbove(await host.layoutWindow(next, edgeRef.current));
      layoutRef.current = next;
      setLayout(next);
    } catch {
      setError("无法调整悬浮窗口");
    } finally {
      busy.current = false;
    }
  };
  const onHidden = useRef(() => {});
  onHidden.current = () => {
    clearTimeout(hideTimer.current);
    void changeLayout(edgeRef.current ? "handle" : "strip");
  };

  useEffect(() => {
    let disposed = false;
    const current = getCurrentWindow();
    const state = current.listen<FloatingState>(FLOATING_STATE, ({ payload }) => {
      if (!disposed) setSnapshot(payload);
    });
    const hidden = current.listen(FLOATING_HIDDEN, () => {
      if (!disposed) onHidden.current();
    });
    void state.then(() => {
      if (!disposed) return send({ type: "request" });
    }).catch(() => {});
    void hidden.catch(() => {});
    return () => {
      disposed = true;
      clearTimeout(hideTimer.current);
      for (const listener of [state, hidden]) void listener.then((unlisten) => unlisten()).catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (layout === "strip" && focusList.current) {
      focusList.current = false;
      listButton.current?.focus();
    }
  }, [layout]);

  const scheduleHide = () => {
    clearTimeout(hideTimer.current);
    if (!edgeRef.current || layoutRef.current !== "strip") return;
    hideTimer.current = setTimeout(() => {
      if (!hovered.current && !root.current?.contains(document.activeElement)) {
        void changeLayout("handle");
      }
    }, 400);
  };
  const reveal = (focus = false) => {
    clearTimeout(hideTimer.current);
    if (focus) focusList.current = true;
    if (layoutRef.current === "handle") void changeLayout("strip");
  };
  const finishDrag = async (event: PointerEvent<HTMLDivElement>, cancelled = false) => {
    try {
      const dock = await host.finishDrag(event, cancelled);
      if (dock === undefined) return;
      edgeRef.current = dock;
      setEdge(dock);
      setLayout(dock ? "handle" : "strip");
    } catch {
      setError("无法移动悬浮窗口");
    }
  };
  const togglePanel = () => {
    clearTimeout(hideTimer.current);
    void changeLayout(layoutRef.current === "panel" ? "strip" : "panel");
  };
  const returnToMain = () => void invoke("return_to_main").catch(() => setError("无法打开主窗口"));
  const transport = (action: FloatingAction) => void send(action).catch(() => setError("无法控制播放"));
  const panelOpen = layout === "panel";

  return (
    <main
      ref={root}
      className={above && panelOpen ? "floating-player floating-player-above" : "floating-player"}
      aria-label="悬浮播放器"
      onPointerEnter={() => { hovered.current = true; reveal(); }}
      onPointerLeave={() => { hovered.current = false; scheduleHide(); }}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) scheduleHide(); }}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !panelOpen) return;
        event.preventDefault();
        focusList.current = true;
        void changeLayout("strip");
      }}
    >
      {layout === "handle" ? (
        <button className="floating-handle" aria-label="展开悬浮播放器" title="展开悬浮播放器" onClick={() => reveal(true)}>
          {edge === "right" ? <DoubleLeftOutlined /> : <DoubleRightOutlined />}
        </button>
      ) : (
        <div className="floating-strip">
          <div
            className="floating-grip"
            title="拖动悬浮播放器"
            onPointerDown={panelOpen ? undefined : host.beginDrag}
            onPointerMove={panelOpen ? undefined : host.moveDrag}
            onPointerUp={(event) => void finishDrag(event)}
            onPointerCancel={(event) => void finishDrag(event, true)}
            onLostPointerCapture={(event) => void finishDrag(event, true)}
          ><EllipsisOutlined rotate={90} aria-hidden /></div>
          <div className="floating-title" title={error || snapshot?.title} role="status">
            {error || (snapshot?.preparing ? "正在准备播放…" : snapshot?.title ?? "未播放")}
          </div>
          <button aria-label="上一首" title="上一首" disabled={!snapshot?.canPrev} onClick={() => transport({ type: "prev" })}>
            <StepBackwardOutlined />
          </button>
          <button className="floating-toggle" aria-label={snapshot?.playing ? "暂停" : "播放"} title={snapshot?.playing ? "暂停" : "播放"}
            disabled={!snapshot?.currentId || snapshot.preparing} onClick={() => transport({ type: "toggle" })}>
            {snapshot?.playing ? <PauseOutlined /> : <PlayCircleOutlined />}
          </button>
          <button aria-label="下一首" title="下一首" disabled={!snapshot?.canNext} onClick={() => transport({ type: "next" })}>
            <StepForwardOutlined />
          </button>
          <button ref={listButton} aria-expanded={panelOpen} aria-controls="floating-tracks" aria-label="歌曲列表" title="歌曲列表" onClick={togglePanel}>
            <UnorderedListOutlined />
          </button>
          <button aria-label="返回主窗口" title="返回主窗口" onClick={returnToMain}><ExpandOutlined /></button>
        </div>
      )}
      <section className="floating-panel" id="floating-tracks" hidden={!panelOpen} aria-label={snapshot?.listName ?? "歌曲列表"}>
        <h1>{snapshot?.listName ?? "歌曲列表"}</h1>
        {snapshot?.tracks.length ? (
          <ul>
            {snapshot.tracks.map((track) => (
              <li key={track.id}>
                <button
                  aria-current={track.id === snapshot.currentId ? "true" : undefined}
                  disabled={!track.playable}
                  title={track.title}
                  onClick={() => transport({ type: "play", id: track.id })}
                >{track.title}</button>
              </li>
            ))}
          </ul>
        ) : <p>暂无歌曲</p>}
      </section>
    </main>
  );
}
