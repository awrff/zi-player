import { describe, expect, it } from "vitest";
import { dockEdge, floatingBounds } from "./floatingBounds";

describe("floating player bounds", () => {
  const area = { x: -1920, y: 60, width: 1920, height: 1020 };

  it("docks to both sides of a scaled display left of the primary monitor", () => {
    const scale = 1.5;
    expect(dockEdge(area, -1900, scale)).toBe("left");
    expect(dockEdge(area, -430, scale)).toBe("right");
    expect(dockEdge(area, -960, scale)).toBeNull();
    expect(floatingBounds(area, { x: -430, y: 200 }, scale, "handle", "right")).toMatchObject({
      x: -33, y: 200, width: 33, height: 66,
    });
    expect(floatingBounds(area, { x: -1900, y: 200 }, scale, "strip", "left")).toMatchObject({
      x: -1920, width: 420,
    });
  });

  it("opens upward near the taskbar and keeps the strip anchored", () => {
    const anchor = { x: -200, y: 1036 };
    const panel = floatingBounds(area, anchor, 1, "panel", null);
    expect(panel).toMatchObject({ x: -280, y: 790, above: true, height: 290 });
    const restored = floatingBounds(area, { x: panel.x, y: panel.y + panel.stripOffset }, 1, "strip", null);
    expect(restored).toMatchObject({ x: -280, y: anchor.y, height: 44 });
  });

  it("keeps both window variants in the work area after changing displays", () => {
    const next = { x: 0, y: 40, width: 240, height: 160 };
    expect(floatingBounds(next, { x: -1000, y: 600 }, 1, "panel", null)).toMatchObject({
      x: 0, y: 40, width: 240, height: 160,
    });
  });
});
