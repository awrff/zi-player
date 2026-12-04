export const FLOATING_WINDOW = "floating";
export const MAIN_WINDOW = "main";
export const FLOATING_STATE = "floating-state";
export const FLOATING_ACTION = "floating-action";
export const FLOATING_HIDDEN = "floating-hidden";

export interface FloatingTrack {
  id: string;
  title: string;
  playable: boolean;
}

export interface FloatingState {
  currentId: string | null;
  title: string;
  playing: boolean;
  preparing: boolean;
  canPrev: boolean;
  canNext: boolean;
  listName: string;
  tracks: FloatingTrack[];
}

export type FloatingAction =
  | { type: "request" | "prev" | "toggle" | "next" }
  | { type: "play"; id: string };
