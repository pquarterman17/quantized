// Reflectometry workspace: how its left side is laid out, and that it is remembered: the tab (Data or Sample), the width
// of the left side and whether it is folded away. Session-to-session, in localStorage (a private or full store only costs
// the memory, never the workspace).

import { create } from "zustand";

export type WsTab = "data" | "sample";

export const LEFT_DEFAULT = 540;
export const LEFT_MIN = 330;
/** Arrow keys on the divider move it by this many px (Shift: 1). */
export const LEFT_STEP = 16;
const KEY = "qz.reflWsLayout";

interface Layout {
  tab: WsTab;
  /** The left side's width in px, before the window's own limits (CSS keeps room for the plots). */
  width: number;
  folded: boolean;
}

interface State extends Layout {
  setTab: (tab: WsTab) => void;
  setWidth: (px: number) => void;
  setFolded: (folded: boolean) => void;
}

function load(): Layout {
  const base: Layout = { tab: "data", width: LEFT_DEFAULT, folded: false };
  try {
    const raw = typeof localStorage === "undefined" ? null : localStorage.getItem(KEY);
    if (!raw) return base;
    const p = JSON.parse(raw) as Partial<Layout>;
    return {
      tab: p.tab === "sample" ? "sample" : "data",
      width: typeof p.width === "number" && Number.isFinite(p.width) && p.width >= LEFT_MIN && p.width <= 4000 ? Math.round(p.width) : LEFT_DEFAULT,
      folded: p.folded === true,
    };
  } catch {
    return base;
  }
}

function save(l: Layout): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(l));
  } catch {
    /* the layout is not remembered; nothing else is lost */
  }
}

export const useReflWsLayout = create<State>((set, get) => {
  const put = (patch: Partial<Layout>): void => {
    const { tab, width, folded } = { ...get(), ...patch };
    set(patch);
    save({ tab, width, folded });
  };
  return {
    ...load(),
    setTab: (tab) => get().tab !== tab && put({ tab }),
    setWidth: (px) => {
      const width = Math.max(LEFT_MIN, Math.round(px));
      if (width !== get().width) put({ width });
    },
    setFolded: (folded) => get().folded !== folded && put({ folded }),
  };
});

/** Tests only: read what is stored. */
export const storedLayout = (): Layout => load();
