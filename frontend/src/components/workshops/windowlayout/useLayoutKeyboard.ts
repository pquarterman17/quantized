// Ctrl+Alt+D runs Plot | Data side by side (isPlotDataKey).
// F6 / Shift+F6 cycle focus through the windows (WORKSPACE_LAYOUT_PLAN
// "Keyboard and accessibility", D13): Library, then the left stack (top to
// bottom), the centre (left to right), the right stack, the bottom (left to
// right), the floating windows (back to front) and the Action bar. Focus lands on the
// window's title bar (`focusTitleBar`); Tab enters it.
// F6 is free in the app's shortcut map; it is claimed only while windows mode
// is on (this hook lives in the lazy host) and, like every app shortcut, never
// under a modal dialog (lib/appShortcuts).

import { useEffect } from "react";

import { activate } from "../../../lib/windowLayout/ops";

import { isModalOpen, listenForAppShortcuts } from "../../../lib/appShortcuts";
import { isEditingTarget } from "../../../lib/editingTarget";
import type { WindowLayoutV1, WindowRef } from "../../../lib/windowLayout/types";
import { applyLayout, canPlotBesideData, focusRef, isShown, plotBesideDataWindows, plotIdOf, plotWindowOf } from "../../../store/windowLayoutActions";
import { useActionBar } from "../../../store/actionBar";
import { closeFromChrome } from "./chromeActions";
import { cycleTarget, readingOrder } from "./layoutGeometry";
import { isSingleWindow, popOutOf } from "../../../store/popouts";

type Stop = WindowRef | "library" | "bar";

const FRAME = "[data-wl-window], .qzk-plotwin, [data-tool-window]";

/** The window (or the Library, or the Action bar) that holds `el`, if any. */
export function stopOf(el: Element | null): Stop | null {
  if (!el) return null;
  if (el.closest(".qzk-library")) return "library";
  if (el.closest(".qzk-actionbar")) return "bar";
  const frame = el.closest(FRAME);
  const ref = frame?.querySelector("[data-wl-focus]")?.getAttribute("data-wl-focus");
  return (ref as WindowRef | undefined) ?? null;
}

/** The window a key pressed at `el` acts on: from the Action bar, the window the bar acts on. */
export function windowAt(el: Element | null): Exclude<Stop, "bar"> | null {
  const stop = stopOf(el);
  return stop === "bar" ? (useActionBar.getState().target.ref as WindowRef | null) : stop;
}

const TITLE_BARS = ".qzk-wl-title, .qzk-plotwin-titlebar, .qzk-win-title";

/** Focus `ref`'s title bar (the plan's F6 target): a docked frame marks its own
 *  bar, a floating plot or tool window's dock-button group sits inside theirs.
 *  A bar that is not a tab stop yet becomes a programmatic one (tabindex -1). */
export function focusTitleBar(ref: WindowRef): boolean {
  // A window that is out is brought to the front instead (never a second one).
  const out = popOutOf(ref.startsWith("tool:") ? ref.slice(5) : isSingleWindow(ref) ? ref : "");
  if (out) {
    out.win.focus();
    return true;
  }
  const mark = document.querySelector<HTMLElement>(`[data-wl-focus="${CSS.escape(ref)}"]`);
  // Behind another tab: bring it forward, then focus it once it is shown.
  if (mark?.closest("[hidden]")) {
    applyLayout((l) => activate(l, ref));
    focusTitleBarSoon(ref);
    return true;
  }
  const bar = mark?.closest<HTMLElement>(TITLE_BARS) ?? mark;
  if (!bar) return false;
  if (!bar.hasAttribute("tabindex")) bar.tabIndex = -1;
  bar.focus();
  return true;
}

/** Focus `ref`'s title bar once it exists: a window that moves between slots is rebuilt (and a frame may
 *  still be loading), so try on the next frames, giving up after a second or so. */
export function focusTitleBarSoon(ref: WindowRef): void {
  let tries = 0;
  const go = () => {
    if (!focusTitleBar(ref) && ++tries < 60) requestAnimationFrame(go);
  };
  requestAnimationFrame(go);
}

function focusStop(stop: Stop): void {
  if (stop === "library") {
    const lib = document.querySelector<HTMLElement>(".qzk-library");
    lib?.querySelector<HTMLElement>('[tabindex="0"], input, button')?.focus();
    return;
  }
  if (stop === "bar") {
    document.querySelector<HTMLElement>(".qzk-actionbar [data-bar-stop][tabindex='0']")?.focus(); // own-document: main-only (the bar is App's row)
    return;
  }
  focusRef(stop);
  focusTitleBar(stop);
}

/** Ctrl+Alt+D (Cmd+Option+D on macOS): Plot | Data side by side (owner decision 2026-11-24, D13). Matched on
 *  the physical key, because Option+D types "∂" on a Mac. Ctrl+Shift+D stays Duplicate Window. */
export function isPlotDataKey(e: KeyboardEvent): boolean {
  return (e.ctrlKey || e.metaKey) && e.altKey && !e.shiftKey && e.code === "KeyD";
}

export function useLayoutKeyboard(layout: WindowLayoutV1 | null, libraryShown: boolean): void {
  useEffect(() => {
    if (!layout) return;
    return listenForAppShortcuts((e) => {
      if (isPlotDataKey(e)) {
        if (isEditingTarget(e.target) || !canPlotBesideData()) return;
        e.preventDefault();
        plotBesideDataWindows();
        return;
      }
      if (e.key !== "F6" || e.ctrlKey || e.metaKey || e.altKey) return;
      const order: Stop[] = [...(libraryShown ? (["library"] as const) : []), ...readingOrder(layout, (r) => isShown(layout, r)), "bar"];
      const next = cycleTarget(order, stopOf(document.activeElement), e.shiftKey ? -1 : 1);
      if (!next) return;
      e.preventDefault();
      focusStop(next);
    });
  }, [layout, libraryShown]);
}

/** Ctrl/Cmd+Shift+W closes the window the keyboard is in. The Window menu's own handler closes the store's
 *  FOCUSED window, and a map (or worksheet) window is never that (a click only raises it), so from inside one
 *  the key did nothing (UX pass 4 m-5). In the capture phase, so that handler does not also close the plot
 *  that is focused behind it. From anywhere else it is untouched. */
export function useCloseWindowKey(): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || !e.shiftKey || e.altKey || e.key.toLowerCase() !== "w" || isModalOpen() || isEditingTarget(e.target)) return;
      const stop = windowAt(document.activeElement);
      const id = stop && stop !== "library" ? plotIdOf(stop) : null;
      const kind = id === null ? undefined : plotWindowOf(id)?.kind;
      if (!stop || stop === "library" || !kind || kind === "plot") return; // a plot is the focused window: the menu's handler closes it
      e.preventDefault();
      e.stopImmediatePropagation();
      closeFromChrome(stop);
    };
    document.addEventListener("keydown", onKey, true);
    return () => document.removeEventListener("keydown", onKey, true);
  }, []);
}
