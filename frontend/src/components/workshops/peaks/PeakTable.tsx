// Peaks workshop — a selectable table for the detected/fitted peak lists
// (UX-R6 follow-up). Same `qz-table` look as primitives/DataTable, but a row
// click/keyboard gesture reports a selection (peakSelection.ts's
// click/ctrl/shift-click contract) instead of just rendering static cells —
// DataTable itself (primitives/, outside this lane) is left untouched.
//
// `onSelect` OMITTED (K1 review finding) means this table is currently the
// NON-governing one (PeaksPanel.tsx: only one of detected/fitted ever backs
// "Label peaks" at a time) — it renders fully inert, matching the read-only
// DataTable it replaced: no `aria-selected`, no highlight, no tab stop, no
// click/keyboard handler at all. A row must never look selected while the
// action that would use it ignores it. It also carries `data-inert` in that
// case (review follow-up) so components.css can suppress the hover it would
// otherwise share with its interactive twin sitting right beside it.
//
// Roving tabindex (K2 review finding): exactly ONE row is a Tab stop at a
// time — the LibraryDetails.tsx convention (`tabIndex={key === rovingKey ?
// 0 : -1}`) — not "every row", which turned a 20-40-peak table into that
// many Tab stops before reaching the Fit/Label buttons. Arrow keys move the
// roving stop (focus only); Shift+Arrow also extends the range selection,
// falling out of the same key handler for free.
import { useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";

import type { SelectMods } from "./peakSelection";
import { isDeleteKey } from "../../../lib/deleteKey";

interface Props {
  /** Accessible table name (`aria-label`) — how tests/AT distinguish the
   *  detected-peaks table from the fitted-peaks one. */
  ariaLabel: string;
  columns: ReactNode[];
  rows: ReactNode[][];
  selected: ReadonlySet<number>;
  /** Omit to render this table inert (non-governing) — see module header. */
  onSelect?: (index: number, mods: SelectMods) => void;
  /** Optional owner for Delete/Backspace. The table always consumes those
   *  keys so they can never fall through to dataset deletion. */
  onDelete?: () => void;
  /** Rows that need review: marked with a warning stripe (the text lives in a cell). */
  flagged?: ReadonlySet<number>;
}

function modsFrom(e: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }): SelectMods {
  return { shift: e.shiftKey, ctrlOrMeta: e.ctrlKey || e.metaKey };
}

export default function PeakTable({ ariaLabel, columns, rows, selected, onSelect, onDelete, flagged }: Props) {
  const interactive = onSelect != null;
  const [rovingIndex, setRovingIndex] = useState(0);
  // Clamp rather than store the clamped value — `rows.length` can shrink
  // (fewer peaks after a re-detect) without this table unmounting.
  const focusIndex = rows.length === 0 ? 0 : Math.min(rovingIndex, rows.length - 1);

  const onRowKeyDown = (index: number) => (e: KeyboardEvent<HTMLTableRowElement>) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      onSelect?.(index, modsFrom(e));
      return;
    }
    // Delete/Backspace: CONSUMED, deliberately without doing anything. A peak
    // row has no delete semantics of its own, but useGlobalShortcuts.ts's
    // window listener removes the selected DATASET(s) on this key whenever no
    // closer handler called preventDefault() and the target isn't a text
    // field. A focused <tr> is neither, so without this the keystroke reached
    // that handler and silently destroyed data — the exact failure its own
    // header documents ("trouble hitting delete of the box and I ended up
    // deleting the dataset") and the protocol it prescribes for any component
    // with its own focused selection. This table newly makes a row focusable
    // AND visibly selected, so it must opt in. preventDefault() is also what
    // stops Backspace triggering the browser's Back navigation.
    if (isDeleteKey(e)) {
      e.preventDefault();
      onDelete?.();
      return;
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const dir = e.key === "ArrowDown" ? 1 : -1;
    const next = Math.min(rows.length - 1, Math.max(0, index + dir));
    if (next === index) return;
    // Shift+Arrow extends the range selection to the new row (mirrors
    // shift-click) — falls out of the same navigation step, not a separate
    // gesture: navigation and selection stay independent otherwise (a bare
    // arrow moves focus only, matching LibraryDetails.tsx's convention).
    // `anchorHint: index` (N1 fix) — `index` is the row this press STARTED
    // from (the roving position before this move), which is exactly what a
    // keyboard-only sequence with no preceding click needs as its anchor;
    // `select`'s shift branch only consumes it once (the first press of a
    // sequence), so passing it on every press is harmless.
    if (e.shiftKey) onSelect?.(next, { shift: true, ctrlOrMeta: false, anchorHint: index });
    setRovingIndex(next);
    (e.currentTarget.parentElement?.children[next] as HTMLElement | undefined)?.focus();
  };

  const onRowClick = (index: number) => (e: MouseEvent<HTMLTableRowElement>) => onSelect?.(index, modsFrom(e));

  return (
    // A wide table scrolls sideways inside its window (docked in a narrow column it was clipped on the right).
    <div style={{ overflowX: "auto", maxWidth: "100%" }}>
    <table className="qz-table" aria-label={ariaLabel} data-inert={interactive ? undefined : true}>
      <thead>
        <tr>
          {columns.map((c, i) => (
            <th key={i}>{c}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => {
          const isSelected = interactive && selected.has(i);
          return (
            <tr
              key={i}
              aria-selected={interactive ? isSelected : undefined}
              // No tabIndex AT ALL when inert: tabIndex={-1} is not a tab stop
              // but IS click-focusable, and the inert branch attaches no
              // onKeyDown — so a click followed by ArrowDown reached
              // useGlobalShortcuts.ts's prev/next-dataset navigation, switched
              // the active dataset, and wiped the user's peaks/fitResult.
              tabIndex={interactive ? (i === focusIndex ? 0 : -1) : undefined}
              onFocus={interactive ? () => setRovingIndex(i) : undefined}
              // Design tokens only (CLAUDE.md) — same visual contract as
              // LibraryDetails' `.qzk-details-table tbody tr.selected`
              // (shell.css), applied inline here since that stylesheet is
              // outside this lane's file ownership.
              data-review={flagged?.has(i) ? "true" : undefined}
              style={
                isSelected
                  ? { background: "var(--accent-soft)", boxShadow: "inset 2px 0 var(--accent)" }
                  : flagged?.has(i)
                    ? { boxShadow: "inset 2px 0 var(--warn, #c80)" }
                    : undefined
              }
              onClick={interactive ? onRowClick(i) : undefined}
              onKeyDown={interactive ? onRowKeyDown(i) : undefined}
            >
              {row.map((cell, j) => (
                <td key={j}>{cell}</td>
              ))}
            </tr>
          );
        })}
      </tbody>
    </table>
    </div>
  );
}
