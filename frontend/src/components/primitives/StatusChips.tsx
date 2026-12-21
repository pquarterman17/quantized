// One row of short status facts for an analysis window: "Smeared: dQ",
// "Q in Å⁻¹", "Weighted by dR". A fact that used to be a sentence of
// explanation becomes a chip; the explanation lives in the window's help page
// (lib/windowHelp.ts) and the repo's docs/window-notes.md. Split out of the
// eager primitives barrel for the same bundle reason as Pill and MetaRow.
import type { ReactNode } from "react";

export interface StatusChip {
  /** The chip text: a label, or "Label: value". Keep it a few words. */
  label: ReactNode;
  /** Longer one-sentence reading, shown as the tooltip. */
  title?: string;
  /** Stable key when two chips could share a label. */
  key?: string;
}

export function StatusChips({ chips, label = "Status" }: { chips: readonly (StatusChip | null | false | undefined)[]; label?: string }) {
  const shown = chips.filter((c): c is StatusChip => !!c);
  if (!shown.length) return null;
  return (
    <div className="qz-status-chips" role="group" aria-label={label}>
      {shown.map((c, i) => (
        <span key={c.key ?? i} className="qz-chip" title={c.title}>
          {c.label}
        </span>
      ))}
    </div>
  );
}
