// The palette's fix rows: one for each step that would make a listed, unavailable command runnable
// (the palette's version of ContextMenuRow's `withFixRows`).

import { fixFor, type DisabledFix } from "../../store/disabledFix";
import type { PaletteRow } from "./paletteRows";

export const FIX_ID = "palette.fix.";
export const fixId = (fix: DisabledFix): string => `${FIX_ID}${fix.label}`;

export function paletteFixRows(rows: readonly PaletteRow[], unavailable: ReadonlyMap<string, string>): PaletteRow[] {
  const out = new Map<string, PaletteRow>();
  for (const { a } of rows) {
    const reason = unavailable.get(a.id);
    const fix = fixFor(reason);
    if (!fix) continue;
    // `perEntity`: a step, not a command, so it is not counted as recently used.
    const step = { id: fixId(fix), group: "Next step", label: fix.label, description: reason, perEntity: true, run: fix.run };
    out.set(step.id, { a: step, hits: [], group: step.group });
  }
  return [...out.values()];
}
