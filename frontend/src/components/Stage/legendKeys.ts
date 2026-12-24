// The legend as ONE tab stop (GUI_REDESIGN 5.2): the arrows walk its rows, Space shows / hides the row's curve, Enter
// types its label in place, Ctrl+Up / Down reorders it, Shift+arrows move the box. Shift+F10 still opens the row menu.

import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";

import { withLegendMove } from "../../lib/legendMoveLoader";

const STEP_PX = 16;
const ARROW: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const TOGGLES = ".qzk-legend-toggle[role='checkbox']";

export interface LegendRowActions {
  toggle: () => void;
  edit: () => void;
  /** Move the row one place up (-1) or down (+1) the list. */
  reorder: (by: -1 | 1) => void;
}

/** `rows`: the channels of the rows drawn, top to bottom. */
export function useLegendKeys(rows: readonly number[]) {
  const [at, setAt] = useState<number | null>(null);
  const stop = at !== null && rows.includes(at) ? at : rows[0];
  // A reorder moves the focused row in the DOM (which drops its focus) when the plot's data catches up, maybe some
  // renders later: for a moment after one, a focus that fell to the page is given back to the row.
  const moved = useRef<{ channel: number; box: HTMLElement; until: number } | null>(null);
  useLayoutEffect(() => {
    const m = moved.current;
    if (!m || Date.now() > m.until) return;
    const doc = m.box.ownerDocument;
    if (!doc.activeElement || doc.activeElement === doc.body) m.box.querySelector<HTMLElement>(`[data-channel="${m.channel}"] ${TOGGLES}`)?.focus();
  });
  return (channel: number, actions: LegendRowActions) => ({
    tabIndex: channel === stop ? 0 : -1,
    onFocus: () => setAt(channel),
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      const box = e.currentTarget.closest<HTMLElement>(".qzk-legend");
      const arrow = ARROW[e.key];
      if (e.altKey || !box) return;
      if (e.ctrlKey || e.metaKey) {
        if (!arrow?.[1]) return;
        moved.current = { channel, box, until: Date.now() + 1500 };
        actions.reorder(arrow[1] as -1 | 1);
      } else if (e.shiftKey && arrow) {
        withLegendMove((m) => m.nudgeLegend(box, arrow[0] * STEP_PX, arrow[1] * STEP_PX));
      } else if (arrow || e.key === "Home" || e.key === "End") {
        const all = [...box.querySelectorAll<HTMLElement>(TOGGLES)];
        const i = all.indexOf(e.currentTarget);
        const next = e.key === "Home" ? 0 : e.key === "End" ? all.length - 1 : i + arrow[0] + arrow[1];
        all[Math.min(all.length - 1, Math.max(0, next))]?.focus();
      } else if (e.key === " ") actions.toggle();
      else if (e.key === "Enter") actions.edit();
      else return;
      e.preventDefault(); // also keeps the arrows from the global dataset stepping
      e.stopPropagation();
    },
  });
}
