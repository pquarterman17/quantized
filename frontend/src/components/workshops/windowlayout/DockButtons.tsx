// The title-bar dock buttons of a layout window (WORKSPACE_LAYOUT_PLAN D2):
// ▣ centre, ◧ left, ⬓ bottom, ◨ right (the mockup's order). The button of the
// slot the window is in shows pressed; pressing it again floats the window.
// The group names its window for F6 (`data-wl-focus`), which then focuses the
// window's TITLE BAR (useLayoutKeyboard.focusTitleBar); a docked frame marks
// its own title bar instead (`marker={false}` here). Every button stops
// pointerdown so pressing one never starts a title-bar drag.

import type { PointerEvent } from "react";

import { setStacked, tabsOf } from "../../../lib/windowLayout/ops";
import { kindOf } from "../../../lib/windowLayout/refs";
import type { Slot, WindowRef } from "../../../lib/windowLayout/types";
import { useApp } from "../../../store/useApp";
import { applyLayout, toggleDockRef } from "../../../store/windowLayoutActions";
import PopOutIcon from "../../overlays/PopOutIcon";
import { popOutIdOf, popOutRef } from "./popOutRef";
import { focusTitleBarSoon } from "./useLayoutKeyboard";
import { useCanPopOut, usePopOut } from "../../../store/popouts";

const BUTTONS: { slot: Slot; glyph: string; label: string; where: string }[] = [
  { slot: "centre", glyph: "▣", label: "Dock center", where: "in the center" },
  { slot: "left", glyph: "◧", label: "Dock left", where: "on the left edge" },
  { slot: "bottom", glyph: "⬓", label: "Dock bottom", where: "on the bottom edge" },
  { slot: "right", glyph: "◨", label: "Dock right", where: "on the right edge" },
];

const stop = (e: PointerEvent) => e.stopPropagation();

export default function DockButtons({ refId, slot, title, marker = true }: { refId: WindowRef; slot: Slot | null; title: string; marker?: boolean }) {
  const popId = popOutIdOf(refId);
  const can = useCanPopOut();
  const out = usePopOut(popId ?? undefined) !== undefined;
  const stacked = useApp((s) => s.windowLayout?.placements[refId]?.stacked === true);
  // Offered on an edge that has tabs to leave, and to a window that left them.
  const tabbed = useApp((s) => {
    const tabs = slot !== null && s.windowLayout ? tabsOf(s.windowLayout, slot) : [];
    return tabs.length > 1 && tabs.includes(refId);
  });
  return (
    <span className="qzk-wl-dock" role="group" aria-label={`${title} placement`} data-wl-focus={marker ? refId : undefined}>
      {BUTTONS.map((b) => (
        <button
          key={b.slot}
          type="button"
          className="qzk-wl-dockbtn"
          aria-label={b.label}
          aria-pressed={slot === b.slot}
          title={slot === b.slot ? `Docked ${b.where}; press again to float the window.` : `Dock the window ${b.where}.`}
          onPointerDown={stop}
          onClick={() => {
            toggleDockRef(refId, b.slot);
            // The frame is rebuilt where it lands (a dock or a float swaps its chrome): focus its
            // title bar there rather than letting it fall to <body> or the Library (UX pass 3 m-3).
            focusTitleBarSoon(refId);
          }}
        >
          {b.glyph}
        </button>
      ))}
      {slot !== null && slot !== "centre" && kindOf(refId) !== "plot" && (stacked || tabbed) && (
        <button
          type="button"
          className="qzk-wl-dockbtn"
          aria-label={`Show ${title} outside the tabs`}
          aria-pressed={stacked}
          title={stacked ? "Put the window back into the tabs." : "Show this window alongside the tabs."}
          onPointerDown={stop}
          onClick={() => {
            applyLayout((l) => setStacked(l, refId, !stacked));
            focusTitleBarSoon(refId);
          }}
        >
          ⊟
        </button>
      )}
      {popId !== null && (out || can) && (
        <button
          type="button"
          className="qzk-wl-dockbtn qzk-wl-popout"
          aria-label={out ? `Bring ${title} back` : `Move ${title} to its own window`}
          title={out ? "Put the window back where it was." : "Show the window in a separate desktop window."}
          onPointerDown={stop}
          onClick={() => popOutRef(refId, title)}
        >
          <PopOutIcon out={out} />
        </button>
      )}
    </span>
  );
}
