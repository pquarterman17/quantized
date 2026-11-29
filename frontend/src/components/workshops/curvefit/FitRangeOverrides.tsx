// Global fit: the ONE shared X range (the Fit range section, above) is the
// default for every series; any picked series can be given its own range here,
// in X values or in worksheet rows (row numbers are per worksheet, so a row
// range exists only as an override). An override replaces the shared range for
// that series alone. A box that does not hold a number leaves the override as it was.

import { useState } from "react";

import { fitRangeShapeRefusal, type FitRangeInput } from "../../../lib/analysisRangeRule";
import type { GlobalMember } from "./globalFitData";
import { memberKey } from "./globalFitData";

type Kind = "" | "x" | "rows";

function Row({ label, sheetRows, value, onChange }: {
  label: string;
  sheetRows: number;
  value: FitRangeInput | undefined;
  onChange: (range: FitRangeInput | null) => void;
}) {
  const [kind, setKind] = useState<Kind>(value?.rowRange ? "rows" : value?.range ? "x" : "");
  const [a, setA] = useState(value?.rowRange ? String(value.rowRange.from + 1) : value?.range ? String(value.range.lo) : "");
  const [b, setB] = useState(value?.rowRange ? String(value.rowRange.to + 1) : value?.range ? String(value.range.hi) : "");
  const apply = (k: Kind, from: string, to: string) => {
    setKind(k);
    setA(from);
    setB(to);
    if (!k || from.trim() === "" || to.trim() === "" || !Number.isFinite(Number(from)) || !Number.isFinite(Number(to))) return onChange(null);
    onChange(k === "x" ? { range: { lo: Number(from), hi: Number(to) } } : { rowRange: { from: Number(from) - 1, to: Number(to) - 1 } });
  };
  const why = value ? fitRangeShapeRefusal(value, sheetRows) : null;
  return (
    <div className="qzk-ds-meta" style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginTop: 2 }}>
      <span style={{ flex: "1 1 80px" }} title={label}>{label}</span>
      <select className="qz-select" aria-label={`Own range for ${label}`} value={kind} onChange={(e) => apply(e.target.value as Kind, a, b)}>
        <option value="">Shared range</option>
        <option value="x">Own X range</option>
        <option value="rows">Own rows</option>
      </select>
      {kind && (
        <>
          <input className="qz-input" type="number" aria-label={`${label} from`} value={a} onChange={(e) => apply(kind, e.target.value, b)} style={{ width: 70 }} />
          <input className="qz-input" type="number" aria-label={`${label} to`} value={b} onChange={(e) => apply(kind, a, e.target.value)} style={{ width: 70 }} />
        </>
      )}
      {why && <span role="alert" style={{ color: "var(--danger)", flexBasis: "100%" }}>{why}</span>}
    </div>
  );
}

/** The header's account of which range is in force: the shared one, the shared one except the series with their own, or each series' own. */
export function rangeHeader(shared: string, own: readonly string[], total: number): string {
  if (own.length === 0) return `Fit range per series (shared: ${shared})`;
  if (own.length === total) return "Fit range per series (each series has its own range)";
  return `Fit range per series (shared: ${shared}, except ${own.join(", ")})`;
}

export default function FitRangeOverrides({ members, sheetRows, overrides, onChange, shared }: {
  members: readonly GlobalMember[];
  /** Rows of each member's worksheet. */
  sheetRows: (member: GlobalMember) => number;
  overrides: Record<string, FitRangeInput>;
  onChange: (key: string, range: FitRangeInput | null) => void;
  /** Text of the shared range ("all data", "X 2 – 8"). */
  shared: string;
}) {
  if (members.length === 0) return null;
  const own = members.filter((m) => overrides[memberKey(m)]?.range || overrides[memberKey(m)]?.rowRange).map((m) => m.label);
  return (
    <div role="group" aria-label="Fit range per series" style={{ marginTop: 8 }}>
      <label className="qzk-field-lbl">{rangeHeader(shared, own, members.length)}</label>
      {members.map((m) => (
        <Row key={memberKey(m)} label={m.label} sheetRows={sheetRows(m)} value={overrides[memberKey(m)]} onChange={(range) => onChange(memberKey(m), range)} />
      ))}
    </div>
  );
}
