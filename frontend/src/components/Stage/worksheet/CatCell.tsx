// The categorical cell editor of the worksheet grid (split out of GridRow.tsx, which sits at its size ceiling): a level
// picker, with "+ Add new level…" switching into a text box. See the notes below for why PICKING commits by CODE and TYPING by LABEL.

import { useState } from "react";

import type { CellEditApi } from "./useCellEdit";

/** Sentinel `<select>` value meaning "the user wants to type a new level"
 *  (never a real level string: it is checked as an exact `<option value>`, not parsed from level text). */
const ADD_NEW = "__new__";

interface CatCellProps {
  r: number;
  col: number;
  levels: string[];
  code: number;
  editorName: string;
  cellEdit: CellEditApi;
  onEditCategoricalCell?: (row: number, col: number, label: string) => void;
  onEditCell?: (row: number, col: number, value: number, text?: string) => void;
}

/** P1.6b's categorical cell editor: pick an existing level (commits
 *  immediately, matching a plain select's usual feel) or "+ Add new
 *  level…" to switch into a text box (Enter commits the typed text,
 *  Escape backs out to the picker without losing the edit entirely).
 *
 *  PICKING an option commits by its own INDEX, via the plain numeric
 *  `onEditCell` — never by re-deriving the code from the picked label
 *  text (adversarial review P1: `setCategoricalCell`'s label resolution
 *  is case-INSENSITIVE, so two levels differing only by case, e.g.
 *  "pass"/"PASS", would silently collapse onto whichever sorts first —
 *  the <select> itself already disambiguates them by DOM `<option>`
 *  identity, so the fix is to never throw that information away). TYPING
 *  a new label still goes through `onEditCategoricalCell` (the store's
 *  pick/extend/clear decision) — case-insensitive matching there is
 *  correct and wanted: it's how a stray-case retype of an existing level
 *  avoids creating a near-duplicate. */
export function CatCell({ r, col, levels, code, editorName, cellEdit, onEditCategoricalCell, onEditCell }: CatCellProps) {
  const [addingNew, setAddingNew] = useState(false);
  const currentIndex =
    Number.isInteger(code) && code >= 0 && code < levels.length ? String(code) : "";
  if (addingNew) {
    const commitTyped = (label: string) => {
      onEditCategoricalCell?.(r, col, label);
      setAddingNew(false);
      cellEdit.cancel();
    };
    return (
      <input
        className="qz-input qzk-cell-edit"
        aria-label={`New level, ${editorName}`}
        autoFocus
        value={cellEdit.draft}
        onChange={(e) => cellEdit.setDraft(e.target.value)}
        onBlur={() => commitTyped(cellEdit.draft)}
        onKeyDown={(e) => {
          if (e.key === "Enter") commitTyped(cellEdit.draft);
          if (e.key === "Escape") setAddingNew(false); // back to the picker, still editing
        }}
      />
    );
  }
  return (
    <select
      className="qz-select qzk-cell-edit"
      aria-label={editorName}
      autoFocus
      value={currentIndex}
      onChange={(e) => {
        if (e.target.value === ADD_NEW) {
          cellEdit.setDraft("");
          setAddingNew(true);
          return;
        }
        // "" (— missing —) -> NaN; otherwise the picked option's own
        // index -> that EXACT code, by construction always valid.
        onEditCell?.(r, col, e.target.value === "" ? Number.NaN : Number(e.target.value));
        cellEdit.cancel();
      }}
      onKeyDown={(e) => e.key === "Escape" && cellEdit.cancel()}
    >
      <option value="">— missing —</option>
      {levels.map((l, idx) => (
        <option key={idx} value={idx}>
          {l}
        </option>
      ))}
      <option value={ADD_NEW}>+ Add new level…</option>
    </select>
  );
}
