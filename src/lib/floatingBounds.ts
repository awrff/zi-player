export const STRIP_WIDTH = 280;
export const STRIP_HEIGHT = 44;
export const HANDLE_WIDTH = 22;
export const PANEL_HEIGHT = 246;
const SNAP_DISTANCE = 24;

export type DockEdge = "left" | "right";
export type FloatingLayout = "strip" | "panel" | "handle";
interface Point { x: number; y: number }
interface WorkArea { x: number; y: number; width: number; height: number }

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));

export function dockEdge(area: WorkArea, x: number, scale: number): DockEdge | null {
  const left = x - area.x;
  const right = area.x + area.width - x - STRIP_WIDTH * scale;
  if (Math.min(left, right) > SNAP_DISTANCE * scale) return null;
  return left <= right ? "left" : "right";
}

export function floatingBounds(area: WorkArea, anchor: Point, scale: number, layout: FloatingLayout, edge: DockEdge | null) {
  const width = Math.min(area.width, Math.round((layout === "handle" ? HANDLE_WIDTH : STRIP_WIDTH) * scale));
  const strip = Math.min(area.height, Math.round(STRIP_HEIGHT * scale));
  const stripY = clamp(anchor.y, area.y, area.y + area.height - strip);
  const roomAbove = stripY - area.y;
  const roomBelow = area.y + area.height - stripY - strip;
  const desiredPanel = Math.round(PANEL_HEIGHT * scale);
  const above = layout === "panel" && roomBelow < desiredPanel && roomAbove > roomBelow;
  const panel = layout === "panel" ? Math.min(above ? roomAbove : roomBelow, desiredPanel) : 0;
  const x = edge === "left" ? area.x : edge === "right" ? area.x + area.width - width
    : clamp(anchor.x, area.x, area.x + area.width - width);
  return {
    x: Math.round(x),
    y: Math.round(stripY - (above ? panel : 0)),
    width,
    height: strip + panel,
    above,
    stripOffset: above ? panel : 0,
  };
}
