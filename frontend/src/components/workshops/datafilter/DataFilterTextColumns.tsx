// Local data filter: the TEXT columns of the sheet (a CSV "Group" of strings, kept beside the numbers as
// `metadata.text_columns`, so nothing built from `ds.data.labels` lists them). One row per column: a text test
// (is / is not / contains / begins with / is one of / is empty / is not empty) and what to type. The entry is
// built by the worksheet filter bar's own helpers (`lib/filterDraft`: `entryOf`, `draftOf`), saved by column
// name, so a condition made here is the one the bar shows as a chip, and the other way round.

import { useState } from "react";

import { draftOf, entryOf, OP_LABEL, opsFor, operands, sidecarCol, sidecarNames, type DraftOp } from "../../../lib/filterDraft";
import { rowsAreSampled } from "../../../lib/rowSidecars";
import type { ColumnFilter, DataFilter, Dataset } from "../../../lib/types";

export interface DataFilterTextColumnsProps {
  ds: Dataset;
  entries: DataFilter;
  /** Put `entry` in the place of the named text column's condition (null takes it out). */
  setText: (name: string, entry: ColumnFilter | null) => void;
  /** Close the previous undo run: a new gesture starts here. */
  onGesture: () => void;
}

export default function DataFilterTextColumns({ ds, entries, setText, onGesture }: DataFilterTextColumnsProps) {
  const [typing, setTyping] = useState<Record<string, { op: DraftOp; v: string }>>({});
  const names = sidecarNames(ds);
  if (names.length === 0) return null;
  if (rowsAreSampled(ds.pending)) {
    return <div className="qzk-helptext" style={{ color: "var(--text-faint)" }}>Text columns ({names.join(", ")}): available once the whole book is loaded.</div>;
  }
  return (
    <div style={{ display: "grid", gap: 10, marginTop: 10 }} data-filter-text-columns onPointerDownCapture={onGesture} onFocusCapture={onGesture}>
      {names.map((name) => {
        const col = sidecarCol(ds, name);
        const ops = opsFor(ds, col);
        const saved = entries.find((f) => f.tname === name);
        const cur = saved ? draftOf(ds, saved) : null;
        const local = typing[name];
        const op = local?.op ?? cur?.op ?? ops[0];
        const value = local?.v ?? cur?.v1 ?? "";
        const commit = (nextOp: DraftOp, v: string) => {
          setTyping((t) => ({ ...t, [name]: { op: nextOp, v } }));
          const r = entryOf(ds, { col, op: nextOp, v1: v, v2: "" });
          if ("entry" in r) setText(name, r.entry);
          else if (v.trim() === "") setText(name, null);
        };
        const done = () => setTyping(({ [name]: _gone, ...rest }) => rest);
        return (
          <div key={name}>
            <label className="qzk-field-lbl">{name} (text)</label>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <select className="qz-select" aria-label={`${name} text test`} value={op} onChange={(e) => commit(e.target.value as DraftOp, operands(e.target.value as DraftOp) === 0 ? "" : value)} onBlur={done}>
                {ops.map((o) => (
                  <option key={o} value={o}>{OP_LABEL[o]}</option>
                ))}
              </select>
              {operands(op) > 0 && (
                <input className="qz-input" aria-label={`${name} text`} value={value} placeholder={op === "in" ? "a, b, c" : "text"} style={{ minWidth: 0, flex: 1 }} onChange={(e) => commit(op, e.target.value)} onBlur={done} />
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
