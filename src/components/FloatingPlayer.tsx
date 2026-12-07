import { useEffect, useRef, useState, type PointerEvent, type CSSProperties } from "react";
import { LeftOutlined, RightOutlined, ExpandOutlined, PauseOutlined, PlayCircleOutlined, StepBackwardOutlined, StepForwardOutlined, UnorderedListOutlined } from "@ant-design/icons";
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

function FloatingTitle({ text, scroll }: { text: string; scroll: boolean }) {
  const viewport = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLSpanElement>(null);
  const [overflow, setOverflow] = useState(0);

  useEffect(() => {
    const frame = viewport.current;
    const label = content.current;
    if (!frame || !label || !scroll) return;

    const measure = () => setOverflow(Math.max(0, label.getBoundingClientRect().width - frame.clientWidth));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    observer.observe(label);
    return () => observer.disconnect();
  }, [text, scroll]);

  return (
    <div
      ref={viewport}
      className="floating-title"
      title={text}
      role="status"
      data-overflow={scroll && overflow > 1 || undefined}
      style={{ "--title-offset": -overflow + "px" } as CSSProperties}
    >
      <span key={text} ref={content}>{text}</span>
    </div>
  );
}

export default function FloatingPlayer() {
  const [snapshot, setSnapshot] = useState<FloatingState | null>(null);
  const [layout, setLayout] = useState<FloatingLayout>("strip");
  const [above, setAbove] = useState(false);
  const [edge, setEdge] = useState<DockEdge | null>(null);
  const [error, setError] = useState("");
  const host = useFloatingWindow();
  const dockButton = useRef<HTMLButtonElement>(null);
  const restoreDockFocus = useRef(false);
  const listButton = useRef<HTMLButtonElement>(null);
  const busy = useRef(false);
  const queuedLayout = useRef<FloatingLayout | null>(null);
  const layoutRef = useRef(layout);
  const edgeRef = useRef(edge);
  const focusList = useRef(false);

  const changeLayout = async (next: FloatingLayout) => {
    if (busy.current) {
      queuedLayout.current = next;
      return;
    }
    if (layoutRef.current === next) return;
    busy.current = true;
    try {
      setAbove(await host.layoutWindow(next, edgeRef.current));
      layoutRef.current = next;
      setLayout(next);
    } catch {
      setError("无法调整悬浮窗口");
    } finally {
      busy.current = false;
      const queued = queuedLayout.current;
      queuedLayout.current = null;
      if (queued) void changeLayout(queued);
    }
  };
  const onHidden = useRef(() => {});
  onHidden.current = () => {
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
      for (const listener of [state, hidden]) void listener.then((unlisten) => unlisten()).catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (layout === "strip" && focusList.current) {
      focusList.current = false;
      listButton.current?.focus();
    }
    if (layout === "handle" && restoreDockFocus.current) {
      restoreDockFocus.current = false;
      dockButton.current?.focus();
    }
  }, [layout]);

  const reveal = (focus = false) => {
    if (focus) focusList.current = true;
    if (layoutRef.current === "handle") void changeLayout("strip");
  };

  const beginDrag = (event: PointerEvent<HTMLElement>) => {
    if (busy.current || layoutRef.current === "handle") return;
    if (!(event.target instanceof Element) || event.target.closest("button, .floating-panel ul")) return;
    host.beginDrag(event);
  };

  const finishDrag = async (event: PointerEvent<HTMLElement>, cancelled = false) => {
    if (!host.isDragging()) return;
    busy.current = true;
    try {
      const result = await host.finishDrag(event, layoutRef.current, cancelled);
      if (!result) return;
      edgeRef.current = result.edge;
      layoutRef.current = result.layout;
      setEdge(result.edge);
      setLayout(result.layout);
      setAbove(result.above);
    } catch {
      setError("无法移动悬浮窗口");
    } finally {
      busy.current = false;
      const queued = queuedLayout.current;
      queuedLayout.current = null;
      if (queued && edgeRef.current) void changeLayout(queued);
    }
  };
  const togglePanel = () => void changeLayout(layoutRef.current === "panel" ? "strip" : "panel");
  const returnToMain = () => void invoke("return_to_main").catch(() => setError("无法打开主窗口"));
  const transport = (action: FloatingAction) => void send(action).catch(() => setError("无法控制播放"));
  const panelOpen = layout === "panel";

  return (
    <main
      className={above && panelOpen ? "floating-player floating-player-above" : "floating-player"}
      data-dock-handle={layout === "handle" ? edge : undefined}
      aria-label="悬浮播放器"
      onPointerEnter={(event) => {
        if (event.pointerType !== "touch" && !busy.current) reveal();
      }}
      onPointerLeave={(event) => {
        if (event.pointerType !== "touch" && edgeRef.current && !host.isDragging()) void changeLayout("handle");
      }}
      onPointerDown={beginDrag}
      onPointerMove={host.moveDrag}
      onPointerUp={(event) => void finishDrag(event)}
      onPointerCancel={(event) => void finishDrag(event, true)}
      onLostPointerCapture={(event) => void finishDrag(event, true)}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || (!panelOpen && (!edge || layout === "handle"))) return;
        event.preventDefault();
        if (panelOpen) {
          focusList.current = true;
          void changeLayout("strip");
        } else {
          restoreDockFocus.current = true;
          void changeLayout("handle");
        }
      }}
    >
      {layout === "handle" ? (
        <button ref={dockButton} className="floating-handle" aria-label="展开悬浮播放器" title="展开悬浮播放器" onClick={() => reveal(true)}>
          {edge === "right" ? <LeftOutlined /> : <RightOutlined />}
        </button>
      ) : (
        <div className="floating-strip">
          <FloatingTitle
            text={error || (snapshot?.preparing ? "正在准备播放…" : snapshot?.title ?? "未播放")}
            scroll={!error && !snapshot?.preparing && Boolean(snapshot?.currentId)}
          />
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
