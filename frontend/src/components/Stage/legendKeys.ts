// The legend as ONE tab stop (GUI_REDESIGN 5.2): the arrows walk its rows, Space shows / hides the row's curve, Enter
// types its label in place, Ctrl+Up / Down reorders it, Shift+arrows move the box. Shift+F10 still opens the row menu.
// Eager: the roving tab stop and the claim on the key. What the key does is store/legendKeyRun, loaded with the legend.

import { useState, type KeyboardEvent } from "react";

import { withLegendMove } from "../../lib/legendMoveLoader";
import type { LegendRowActions } from "../../store/legendKeyRun";

export type { LegendRowActions };

/** `rows`: the channels of the rows drawn, top to bottom. */
export function useLegendKeys(rows: readonly number[]) {
  const [at, setAt] = useState<number | null>(null);
  const stop = at !== null && rows.includes(at) ? at : rows[0];
  return (channel: number, actions: LegendRowActions) => ({
    tabIndex: channel === stop ? 0 : -1,
    onFocus: () => setAt(channel),
    onKeyDown: (e: KeyboardEvent<HTMLElement>) => {
      const el = e.currentTarget;
      const box = el.closest<HTMLElement>(".qzk-legend");
      const command = e.ctrlKey || e.metaKey;
      if (e.altKey || !box || !(command ? /^Arrow(Up|Down)$/ : /^(Arrow(Left|Right|Up|Down)|Home|End|Enter| )$/).test(e.key)) return;
      e.preventDefault(); // also keeps the arrows from the global dataset stepping
      e.stopPropagation();
      const press = { key: e.key, shiftKey: e.shiftKey, command, channel, el, box };
      withLegendMove((m) => m.runLegendKey(press, actions));
    },
  });
}
