// The window menu button of a layout window's title bar (GUI redesign 4.2, amending WORKSPACE_LAYOUT_PLAN D2): where
// the window goes (dock to a side or the center, float, a desktop window of its own) and, for a graph, its figure and
// window actions. One button takes the place of four dock buttons and five small icons; every row works from the
// keyboard (F6 to the title bar, Tab, Enter), and a right-click on the title bar opens the same menu.
//
// The button's group names its window for F6 (`data-wl-focus`), which then focuses the window's TITLE BAR
// (useLayoutKeyboard.focusTitleBar); a docked frame marks its own title bar instead (`marker={false}`). It stops
// pointerdown, so pressing it never starts a title-bar drag.

import { useEffect, useRef, useState } from "react";

import { setStacked, tabsOf } from "../../../lib/windowLayout/ops";
import { kindOf } from "../../../lib/windowLayout/refs";
import type { Slot, WindowRef } from "../../../lib/windowLayout/types";
import { ownerDoc } from "../../../lib/ownDocument";
import { canMaximize, toggleMaximizeRef, useIsMaximized } from "../../../store/layoutMaximize";
import { askParams } from "../../../store/paramDialog";
import { useCanPopOut, usePopOut } from "../../../store/popouts";
import { useApp } from "../../../store/useApp";
import { applyLayout, isLastPlotWindow, LAST_PLOT_REASON } from "../../../store/windowLayoutActions";
import ContextMenu from "../../overlays/ContextMenu";
import { closeFromChrome } from "./chromeActions";
import { popOutIdOf, popOutRef } from "./popOutRef";
import { focusTitleBarSoon } from "./useLayoutKeyboard";
import { windowMenuItems } from "./windowMenuItems";
import Icon from "../../primitives/Icon";
import { MORE } from "../../../lib/glyphPathsPanels";

/** Title bars whose right-click is this menu; a tool window's own frame keeps the menu it has. */
const OWN_BARS = ".qzk-wl-title, .qzk-plotwin-titlebar";

export default function DockButtons({ refId, slot, title, marker = true }: { refId: WindowRef; slot: Slot | null; title: string; marker?: boolean }) {
  const btn = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false); // the menu shuts on the press on its own button; the click must not open it again
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);
  const win = useApp((s) => s.plotWindows.find((w) => `plot:${w.id}` === refId));
  const datasets = useApp((s) => s.datasets);
  const rebindWindow = useApp((s) => s.rebindWindow);
  const renameWindow = useApp((s) => s.renameWindow);
  const last = useApp((s) => isLastPlotWindow(refId, s.plotWindows));
  const maximized = useIsMaximized(refId);
  const popId = popOutIdOf(refId);
  const can = useCanPopOut();
  const out = usePopOut(popId ?? undefined) !== undefined;
  const stacked = useApp((s) => s.windowLayout?.placements[refId]?.stacked === true);
  // Offered on an edge that has tabs to leave, and to a window that left them.
  const tabbed = useApp((s) => {
    const tabs = slot !== null && s.windowLayout ? tabsOf(s.windowLayout, slot) : [];
    return tabs.length > 1 && tabs.includes(refId);
  });

  useEffect(() => {
    const bar = btn.current?.closest<HTMLElement>(OWN_BARS);
    if (!bar) return;
    const onMenu = (e: MouseEvent) => {
      if ((e.target as Element).closest("input")) return; // a rename field keeps the browser's own menu
      e.preventDefault();
      const r = bar.getBoundingClientRect();
      // The Menu key reports no position: open under the bar.
      setAt(e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : { x: r.left + 8, y: r.bottom });
    };
    bar.addEventListener("contextmenu", onMenu);
    return () => bar.removeEventListener("contextmenu", onMenu);
  }, []);

  const rename = () => {
    if (!win) return;
    void askParams("Rename window", [{ key: "name", label: "Name", type: "text", default: title }], { confirmLabel: "Rename" }).then((p) => {
      const name = String(p?.name ?? "").trim();
      if (name) renameWindow(win.id, name);
    });
  };
  const items = () => windowMenuItems({
    refId, slot, win, datasets, rename,
    rebind: (id) => { if (win) rebindWindow(win.id, id); },
    popOut: popId !== null && (out || can) ? { label: out ? "Bring back from its own window" : "Move to its own window", run: () => popOutRef(refId, title) } : undefined,
    maximize: canMaximize(refId, slot !== null) ? { on: maximized, run: () => toggleMaximizeRef(refId) } : undefined,
    closeOff: last ? LAST_PLOT_REASON : undefined,
    outsideTabs: slot !== null && slot !== "centre" && kindOf(refId) !== "plot" && (stacked || tabbed)
      ? { on: stacked, run: () => { applyLayout((l) => setStacked(l, refId, !stacked)); focusTitleBarSoon(refId); } }
      : undefined,
    close: () => closeFromChrome(refId),
  });

  return (
    <span className="qzk-wl-dock" role="group" aria-label={`${title} placement`} data-wl-focus={marker ? refId : undefined}>
      <button
        ref={btn}
        type="button"
        className="qzk-wl-dockbtn"
        data-wl-menu=""
        aria-label={`${title} window menu`}
        aria-haspopup="menu"
        aria-expanded={at !== null}
        title="Window menu: dock, float, maximize and more."
        onPointerDown={(e) => {
          e.stopPropagation();
          wasOpen.current = at !== null;
        }}
        onDoubleClick={(e) => e.stopPropagation()}
        onClick={() => {
          const shut = wasOpen.current;
          wasOpen.current = false;
          const r = btn.current?.getBoundingClientRect();
          setAt(shut ? null : { x: r?.left ?? 0, y: (r?.bottom ?? 0) + 2 });
        }}
      >
        <span aria-hidden="true"><Icon d={MORE} /></span>
      </button>
      {at && <ContextMenu x={at.x} y={at.y} items={items()} ariaLabel={`${title} window menu`} help={{ label: "windows", query: "graph window" }} returnFocus={btn.current ?? (ownerDoc(null).activeElement as HTMLElement | null)} onClose={() => setAt(null)} />}
    </span>
  );
}
