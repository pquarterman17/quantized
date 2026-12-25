// What a legend key does (components/Stage/legendKeys claims the key at once; this half rides the legend-move chunk,
// lib/legendMoveLoader, which the legend fetches when it mounts).

import { nudgeLegend } from "./legendMove";

const STEP_PX = 16;
const ARROW: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
const TOGGLES = ".qzk-legend-toggle[role='checkbox']";

export interface LegendRowActions {
  toggle: () => void;
  edit: () => void;
  /** Move the row one place up (-1) or down (+1) the list. */
  reorder: (by: -1 | 1) => void;
}

export interface LegendKey {
  key: string;
  shiftKey: boolean;
  /** Ctrl or Cmd: only the vertical arrows are claimed with it. */
  command: boolean;
  channel: number;
  /** The row's toggle that had the key, and the legend box around it. */
  el: HTMLElement;
  box: HTMLElement;
}

/** A reorder moves the focused row in the DOM (which drops its focus) when the plot's data catches up, maybe some
 *  renders later: for a moment after one, a focus that fell to the page is given back to the row. */
function holdFocus(channel: number, box: HTMLElement): void {
  const doc = box.ownerDocument;
  const give = () => {
    if (!doc.activeElement || doc.activeElement === doc.body) box.querySelector<HTMLElement>(`[data-channel="${channel}"] ${TOGGLES}`)?.focus();
  };
  const watch = new MutationObserver(give);
  watch.observe(box, { childList: true, subtree: true });
  setTimeout(() => watch.disconnect(), 1500);
}

export function runLegendKey({ key, shiftKey, command, channel, el, box }: LegendKey, actions: LegendRowActions): void {
  const arrow = ARROW[key];
  if (command) {
    holdFocus(channel, box);
    actions.reorder(arrow![1] as -1 | 1);
  } else if (shiftKey && arrow) {
    nudgeLegend(box, arrow[0] * STEP_PX, arrow[1] * STEP_PX);
  } else if (arrow || key === "Home" || key === "End") {
    const all = [...box.querySelectorAll<HTMLElement>(TOGGLES)];
    const next = key === "Home" ? 0 : key === "End" ? all.length - 1 : all.indexOf(el) + arrow![0] + arrow![1];
    all[Math.min(all.length - 1, Math.max(0, next))]?.focus();
  } else if (key === " ") actions.toggle();
  else actions.edit();
}
