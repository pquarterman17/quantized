// The editor of one condition: column, test, value(s). It reads what is typed through lib/filterDraft (dates as dates) and hands
// back the entry; nothing is saved here. "Add" in the bar offers both homes of a new condition: view only, and plots, fits and statistics.

import { useState } from "react";

import { categoricalLevels } from "../../../lib/categorical";
import { rowsAreSampled } from "../../../lib/rowSidecars";
import type { Join } from "../../../lib/filterEdit";
import { columnName, entryOf, sidecarNames, type FilterDraft, OP_LABEL, opsFor, operands, timeExample } from "../../../lib/filterDraft";
import type { ColumnFilter, Dataset } from "../../../lib/types";
import { Button } from "../../primitives/ButtonSelect";

export interface FilterConditionProps {
  ds: Dataset;
  initial: FilterDraft;
  /** Shown when there is a condition already: how this one joins it. Absent when editing one that is there. */
  join?: Join;
  setJoin?: (j: Join) => void;
  /** One button per home; for an edit, a single "Apply". */
  actions: { label: string; title: string; run: (entry: ColumnFilter) => void }[];
  onCancel: () => void;
}

export default function FilterCondition({ ds, initial, join, setJoin, actions, onCancel }: FilterConditionProps) {
  const [d, setD] = useState<FilterDraft>(initial);
  const [error, setError] = useState("");
  const sidecars = sidecarNames(ds); // text columns kept beside the numbers (a CSV "Group"): named, not numbered
  const sampled = rowsAreSampled(ds.pending); // a still-loading book holds only a SAMPLE of its rows: a text column does not line up with it yet
  const ops = opsFor(ds, d.col);
  const need = operands(d.op);
  const example = timeExample(ds, d.col);
  const levels = categoricalLevels(ds.data, d.col);
  const patch = (p: Partial<FilterDraft>) => {
    setD((s) => ({ ...s, ...p }));
    setError("");
  };
  const submit = (run: (entry: ColumnFilter) => void) => {
    const r = entryOf(ds, d);
    if ("error" in r) setError(r.error);
    else run(r.entry);
  };
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }} data-filter-editor>
      {join && setJoin && (
        <select className="qz-select" aria-label="join with the conditions before" value={join} onChange={(e) => setJoin(e.target.value as Join)}>
          <option value="and">and</option>
          <option value="or">or</option>
        </select>
      )}
      <select
        className="qz-select"
        aria-label="filter column"
        value={d.col}
        onChange={(e) => {
          const col = Number(e.target.value);
          patch({ col, op: opsFor(ds, col).includes(d.op) ? d.op : opsFor(ds, col)[0], v1: "", v2: "" });
        }}
      >
        <option value={-1}>{columnName(ds, -1)}</option>
        {ds.data.labels.map((lab, c) => (
          <option key={`${c}:${lab}`} value={c}>{lab}</option>
        ))}
        {sampled
          ? sidecars.length > 0 && <option disabled value={-2}>text columns: available once the whole book is loaded</option>
          : sidecars.map((n, i) => <option key={`t:${n}`} value={-2 - i}>{n} (text)</option>)}
      </select>
      <select className="qz-select" aria-label="filter operator" value={d.op} onChange={(e) => patch({ op: e.target.value as FilterDraft["op"] })}>
        {ops.map((o) => (
          <option key={o} value={o}>{OP_LABEL[o]}</option>
        ))}
      </select>
      {need >= 1 && (
        <input
          className="qz-input qz-num"
          aria-label="filter value"
          list={levels ? "qz-filter-levels" : undefined}
          placeholder={d.op === "in" ? "a, b, c" : (example ?? "value")}
          value={d.v1}
          aria-invalid={error ? true : undefined}
          onChange={(e) => patch({ v1: e.target.value })}
          style={{ width: example ? 140 : d.op === "in" ? 160 : 100 }}
        />
      )}
      {levels && <datalist id="qz-filter-levels">{levels.map((l) => <option key={l} value={l} />)}</datalist>}
      {need === 2 && (
        <input
          className="qz-input qz-num"
          aria-label="filter value upper"
          placeholder={example ? `and ${example}` : "and"}
          value={d.v2}
          onChange={(e) => patch({ v2: e.target.value })}
          style={{ width: example ? 140 : 100 }}
        />
      )}
      {actions.map((a) => (
        <Button key={a.label} type="button" title={a.title} onClick={() => submit(a.run)}>
          {a.label}
        </Button>
      ))}
      <Button type="button" onClick={onCancel}>Cancel</Button>
      {error && <span className="qzk-ds-meta" role="alert" style={{ color: "var(--danger)" }}>{error}</span>}
    </span>
  );
}
