
import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import FloatingPlayer from "./FloatingPlayer";
import { FLOATING_STATE, type FloatingState } from "@/lib/floatingPlayback";

const host = vi.hoisted(() => ({
  layoutWindow: vi.fn(async () => false),
  beginDrag: vi.fn(),
  moveDrag: vi.fn(),
  finishDrag: vi.fn(),
  isDragging: vi.fn(() => true),
  emitTo: vi.fn(async () => {}),
  listeners: new Map<string, (event: { payload: FloatingState }) => void>(),
}));

vi.mock("@/hooks/useFloatingWindow", () => ({ useFloatingWindow: () => host }));
vi.mock("@tauri-apps/api/event", () => ({ emitTo: host.emitTo }));
vi.mock("@tauri-apps/api/window", () => ({
  getCurrentWindow: () => ({
    listen: async (name: string, callback: (event: { payload: FloatingState }) => void) => {
      host.listeners.set(name, callback);
      return () => host.listeners.delete(name);
    },
  }),
}));

it("keeps the docked panel open across child boundaries and closes immediately on exit despite mouse focus", async () => {
  host.finishDrag.mockResolvedValue({ edge: "right", layout: "handle", above: false });
  render(<FloatingPlayer />);
  const player = screen.getByRole("main");

  await act(async () => {
    host.listeners.get(FLOATING_STATE)?.({ payload: {
      currentId: "song", title: "测试歌曲", playing: true, preparing: false,
      canPrev: true, canNext: false, listName: "测试歌单",
      tracks: [{ id: "song", title: "测试歌曲", playable: true }],
    } });
    fireEvent.pointerUp(player);
  });
  host.isDragging.mockReturnValue(false);

  await act(async () => { fireEvent.pointerOver(player); });
  const pause = screen.getByRole("button", { name: "暂停" });
  pause.focus();
  fireEvent.click(pause);
  expect(host.emitTo).toHaveBeenCalledWith("main", "floating-action", { type: "toggle" });
  fireEvent.pointerOut(pause, { relatedTarget: document.body });
  expect(host.layoutWindow).toHaveBeenLastCalledWith("handle", "right");
  await screen.findByRole("button", { name: "展开悬浮播放器" });

  await act(async () => { fireEvent.pointerOver(player); });
  const list = screen.getByRole("button", { name: "歌曲列表" });
  await act(async () => { fireEvent.click(list); });
  const song = screen.getByRole("button", { name: "测试歌曲" });
  fireEvent.pointerOut(list, { relatedTarget: song });
  expect(host.layoutWindow).toHaveBeenLastCalledWith("panel", "right");
  fireEvent.pointerOut(song, { relatedTarget: document.body });
  expect(host.layoutWindow).toHaveBeenLastCalledWith("handle", "right");
  await screen.findByRole("button", { name: "展开悬浮播放器" });
});
