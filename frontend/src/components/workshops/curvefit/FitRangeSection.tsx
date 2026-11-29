// Curve Fit's "Fit range" section: collapsed by default, with the active range
// said in its header so a subset is never hidden inside a closed section.
// Controls: X values or worksheet Rows (typed), a drag across the main plot
// (fills the X boxes), "Use visible range" and the pre-picked ranges the plot
// holds (offered, never applied on their own), and the toggle that draws the
// fitted curve across all the data. The rules are lib/fitRangeRule; the state
// is ./useFitRange. Every fit mode reads the range from the same selection item.

import { useEffect, useState, type ReactNode } from "react";

import { Button } from "../../primitives";
import type { CalcResult, Dataset } from "../../../lib/types";
import { extendRefusal, useExtendCurve, useExtendFitCurve } from "./useExtendFitCurve";
import { useFitRange } from "./useFitRange";

const box = { display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginTop: 4 } as const;
const note = { color: "var(--text-faint)", fontSize: "var(--font-size-sm)" } as const;

const text = (n: number | undefined, plus = 0): string => (n === undefined || !Number.isFinite(n) ? "" : String(n + plus));

/** One From / To pair, applied once both hold numbers. */
function Pair({ label, lo, hi, step, onChange }: {
  label: string;
  lo: string;
  hi: string;
  step: string;
  onChange: (lo: string, hi: string) => void;
}) {
  return (
    <div style={box}>
      <label className="qzk-field-lbl" style={{ margin: 0 }}>{label} From
        <input className="qz-input" type="number" step={step} aria-label={`${label} from`} value={lo} placeholder="first" onChange={(e) => onChange(e.target.value, hi)} />
      </label>
      <label className="qzk-field-lbl" style={{ margin: 0 }}>To
        <input className="qz-input" type="number" step={step} aria-label={`${label} to`} value={hi} placeholder="last" onChange={(e) => onChange(lo, e.target.value)} />
      </label>
    </div>
  );
}

export default function FitRangeSection({ active, modelName, result = null, xOnly = false, extras }: {
  active: Dataset | null;
  /** The fit showing, for the curve toggle. */
  result?: CalcResult | null;
  /** The library model fitted (the curve toggle needs its closed form); absent = no toggle. */
  modelName?: string;
  /** Global fit: the shared range is X values only (a row range is a per-series override). */
  xOnly?: boolean;
  /** Mode-specific controls (the Global fit's per-dataset overrides). */
  extras?: ReactNode;
}) {
  const r = useFitRange(active);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<"x" | "rows">(r.rowRange ? "rows" : "x");
  const [xLo, setXLo] = useState(text(r.range?.lo));
  const [xHi, setXHi] = useState(text(r.range?.hi));
  const [rowFrom, setRowFrom] = useState(text(r.rowRange?.from, 1));
  const [rowTo, setRowTo] = useState(text(r.rowRange?.to, 1));
  const extend = useExtendCurve();
  useExtendFitCurve(active, modelName ?? "", result);
  // A change from outside the boxes (a drag, an offer, a template, Whole data) shows in them.
  useEffect(() => {
    setXLo(text(r.range?.lo));
    setXHi(text(r.range?.hi));
  }, [r.range?.lo, r.range?.hi]);
  useEffect(() => {
    setRowFrom(text(r.rowRange?.from, 1));
    setRowTo(text(r.rowRange?.to, 1));
    if (r.rowRange) setMode("rows");
  }, [r.rowRange?.from, r.rowRange?.to]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (r.range && !r.rowRange) setMode("x");
  }, [r.range?.lo, r.range?.hi]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!active || !r.item) return null;
  const sheetRows = active.data.time.length;
  const typedX = (lo: string, hi: string) => {
    setXLo(lo);
    setXHi(hi);
    if (lo.trim() === "" && hi.trim() === "") return r.clearX();
    if (lo.trim() !== "" && hi.trim() !== "" && Number.isFinite(Number(lo)) && Number.isFinite(Number(hi))) r.setX(Number(lo), Number(hi));
  };
  const typedRows = (from: string, to: string) => {
    setRowFrom(from);
    setRowTo(to);
    if (from.trim() === "" && to.trim() === "") return r.clearRows();
    if (from.trim() !== "" && to.trim() !== "" && Number.isInteger(Number(from)) && Number.isInteger(Number(to))) r.setRows(Number(from) - 1, Number(to) - 1);
  };
  // Row numbers mean different points on different worksheets: a batch of several shares an X range only.
  const rowsAllowed = r.items < 2 && !xOnly;
  const pending = (mode === "x" ? [xLo, xHi] : [rowFrom, rowTo]).some((v) => v.trim() !== "");
  const unapplied = pending && (mode === "x"
    ? !(r.range && String(r.range.lo) === xLo.trim() && String(r.range.hi) === xHi.trim())
    : !(r.rowRange && String(r.rowRange.from + 1) === rowFrom.trim() && String(r.rowRange.to + 1) === rowTo.trim()));
  const whyNoExtend = modelName === undefined ? "Extending the curve needs a library model." : extendRefusal(modelName);

  return (
    <section className="qzk-fit-range" aria-label="Fit range" style={{ marginTop: 4 }}>
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)}
        style={{ background: "none", border: "none", padding: 0, display: "flex", gap: 6, color: "var(--text)", font: "inherit", textAlign: "left" }}
        data-testid="cf-fit-range">
        <span aria-hidden>{open ? "▾" : "▸"}</span>
        <span>{r.label}</span>
      </button>
      {r.problem && <div role="alert" style={{ ...note, color: "var(--danger)" }}>{r.problem}</div>}
      {open && (
        <div style={{ maxHeight: "40vh", overflowY: "auto" }}>
          <div style={box} role="group" aria-label="Range kind">
            <Button size="sm" variant={mode === "x" ? "primary" : "ghost"} aria-pressed={mode === "x"} onClick={() => setMode("x")}>X values</Button>
            <Button size="sm" variant={mode === "rows" ? "primary" : "ghost"} aria-pressed={mode === "rows"} disabled={!rowsAllowed}
              title={rowsAllowed ? "Worksheet row numbers, 1-based, ends included" : "Row numbers mean different points on different worksheets: several worksheets share an X range"}
              onClick={() => setMode("rows")}>Rows</Button>
          </div>
          {mode === "x"
            ? <Pair label="X" lo={xLo} hi={xHi} step="any" onChange={typedX} />
            : <Pair label="Row" lo={rowFrom} hi={rowTo} step="1" onChange={typedRows} />}
          {unapplied && !r.problem && <div style={note}>Not applied yet: enter both ends.</div>}
          <div style={box}>
            <Button size="sm" title="Drag across the data on the main plot; the X From / To boxes take the drag" onClick={r.arm}>Drag on plot</Button>
            {r.armed && <span role="status" style={note}>Drag across the data on the plot… <Button size="sm" variant="ghost" onClick={r.cancel}>Cancel</Button></span>}
            <Button size="sm" variant="ghost" disabled={!r.visible} title={r.visible ? "Fit the X range the plot shows now" : "The plot shows all the data"} onClick={r.useVisible}>Use visible range</Button>
            <Button size="sm" variant="ghost" disabled={!r.range && !r.rowRange && !r.item.rowIds} onClick={r.clear}>Whole data</Button>
          </div>
          {r.offers.length > 0 && (
            <div style={box}>
              {r.offers.map((offer) => <Button key={offer.label} size="sm" variant="ghost" onClick={offer.apply}>{offer.label}</Button>)}
            </div>
          )}
          {extras}
          <label style={{ ...box, ...note }} title={whyNoExtend ?? "Draw the fitted curve over all the data, not only the fitted range"}>
            <input type="checkbox" checked={extend.on} disabled={!!whyNoExtend} onChange={(e) => extend.set(e.target.checked)} />
            Extend the curve across all the data
          </label>
          {whyNoExtend && <div style={note}>{whyNoExtend}</div>}
          <div style={note}>{sheetRows.toLocaleString()} rows in this worksheet. Excluded rows stay out of the fit.</div>
        </div>
      )}
    </section>
  );
}
