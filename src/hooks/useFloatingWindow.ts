import { useRef, type PointerEvent } from "react";
import {
  currentMonitor, cursorPosition, getCurrentWindow, LogicalSize, monitorFromPoint, PhysicalPosition, PhysicalSize,
  type Monitor,
} from "@tauri-apps/api/window";
import { dockEdge, floatingBounds, PANEL_HEIGHT, STRIP_HEIGHT, STRIP_WIDTH, type DockEdge, type FloatingLayout } from "@/lib/floatingBounds";

const workArea = (monitor: Monitor) => ({
  x: monitor.workArea.position.x,
  y: monitor.workArea.position.y,
  width: monitor.workArea.size.width,
  height: monitor.workArea.size.height,
});

interface Drag {
  pointerId: number;
  start: Promise<PhysicalPosition | null>;
  move: Promise<void>;
  pending: boolean;
}

export function useFloatingWindow() {
  const window = getCurrentWindow();
  const offsetY = useRef(0);
  const drag = useRef<Drag | null>(null);

  const layoutWindow = async (layout: FloatingLayout, edge: DockEdge | null, destination?: PhysicalPosition, screen?: Monitor | null) => {
    const monitor = screen ?? await currentMonitor();
    const position = destination ?? await window.outerPosition().catch(() => null);
    if (!monitor || !position) {
      await window.setSize(new LogicalSize(STRIP_WIDTH, layout === "panel" ? STRIP_HEIGHT + PANEL_HEIGHT : STRIP_HEIGHT));
      return false;
    }
    const bounds = floatingBounds(workArea(monitor), {
      x: position.x,
      y: position.y + (destination ? 0 : offsetY.current),
    }, monitor.scaleFactor, layout, edge);
    await window.setSize(new PhysicalSize(bounds.width, bounds.height));
    await window.setPosition(new PhysicalPosition(bounds.x, bounds.y)).catch(() => {});
    offsetY.current = bounds.stripOffset;
    return bounds.above;
  };

  const beginDrag = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0 || drag.current) return;
    event.preventDefault();
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    const start = Promise.all([cursorPosition(), window.outerPosition()])
      .then(([cursor, position]) => new PhysicalPosition(cursor.x - position.x, cursor.y - position.y))
      .catch(() => {
        if (handle.hasPointerCapture(event.pointerId)) handle.releasePointerCapture(event.pointerId);
        void window.startDragging().catch(() => {});
        return null;
      });
    drag.current = { pointerId: event.pointerId, start, move: Promise.resolve(), pending: false };
  };

  const moveDrag = (event: PointerEvent<HTMLElement>) => {
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId || active.pending) return;
    active.pending = true;
    active.move = active.start.then(async (offset) => {
      if (!offset) return;
      const cursor = await cursorPosition();
      await window.setPosition(new PhysicalPosition(cursor.x - offset.x, cursor.y - offset.y));
    }).catch(() => {}).finally(() => { active.pending = false; });
  };

  const finishDrag = async (event: PointerEvent<HTMLElement>, layout: FloatingLayout, cancelled = false) => {
    const active = drag.current;
    if (!active || active.pointerId !== event.pointerId) return undefined;
    drag.current = null;
    await active.move;
    const offset = await active.start;
    if (!offset || cancelled) return undefined;

    const cursor = await cursorPosition();
    const monitor = await monitorFromPoint(cursor.x, cursor.y);
    if (!monitor) return undefined;
    const destination = new PhysicalPosition(cursor.x - offset.x, cursor.y - offset.y);
    const edge = dockEdge(workArea(monitor), destination.x, monitor.scaleFactor);
    destination.y += offsetY.current;
    const nextLayout = edge ? "handle" : layout;
    const above = await layoutWindow(nextLayout, edge, destination, monitor);
    return { edge, layout: nextLayout, above };
  };

  return { layoutWindow, beginDrag, moveDrag, finishDrag, isDragging: () => drag.current !== null };
}
