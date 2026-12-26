// The subset-range section every range-aware analysis shows (Curve Fit's, built in
// #1292, extracted here): collapsed by default, with the active range said in its
// header so a subset is never hidden inside a closed section. Controls: X values or
// worksheet Rows (typed; a tool with no X role offers Rows only), a drag across the
// main plot (fills the X boxes), "Use visible range" and the pre-picked ranges the
// plot holds (offered, never applied on their own). The rules are
// lib/analysisRangeRule; the state is ./useAnalysisRange. Clicking or typing anywhere
// in the tool's window makes it the focused range tool: its edge lines are the ones
// drawn on the main plot and its selection is the shared one.

import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";

import { Button } from "../../primitives";
import type { Dataset } from "../../../lib/types";
import { useRangeReplayBlock } from "../../../store/rangeReplayBlock";
import { useApp } from "../../../store/useApp";
import { useRangeDrag } from "../../../store/rangeDragLive";
import { lastEdgeMove, undoRangeEdgeMove, useRangeEdgeUndo } from "../../../store/rangeEdgeMove";
import { columnName } from "./plotXGuard";
import { focusRangeTool } from "./rangeEdgeLines";
import { useAnalysisRange, type RangeOptions } from "./useAnalysisRange";
import { listenEachDocument } from "../../../lib/focusedDoc";
import { isElement } from "../../../lib/ownDocument";
import Icon from "../../primitives/Icon";
import { CHEVRON_DOWN, CHEVRON_RIGHT } from "../../../lib/glyphPaths";

const box = { display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginTop: 4 } as const;
const note = { color: "var(--text-faint)", fontSize: "var(--font-size-sm)" } as const;

const text = (n: number | undefined, plus = 0): string => (n === undefined || !Number.isFinite(n) ? "" : String(n + plus));

/** One From / To pair, applied once both hold numbers. */
function Pair({ label, shown = label, lo, hi, step, onChange }: {
  label: string;
  /** The visible name (a tool whose X is a named column says which); the accessible name stays `label`. */
  shown?: string;
  lo: string;
  hi: string;
  step: string;
  onChange: (lo: string, hi: string) => void;
}) {
  return (
    <div style={box}>
      <label className="qzk-field-lbl" style={{ margin: 0 }}>{shown} From
        <input className="qz-input" type="number" step={step} aria-label={`${label} from`} value={lo} placeholder="first" onChange={(e) => onChange(e.target.value, hi)} />
      </label>
      <label className="qzk-field-lbl" style={{ margin: 0 }}>To
        <input className="qz-input" type="number" step={step} aria-label={`${label} to`} value={hi} placeholder="last" onChange={(e) => onChange(lo, e.target.value)} />
      </label>
    </div>
  );
}

export interface AnalysisRangeSectionProps extends RangeOptions {
  /** The tool's id, which is also its window id (`data-tool-window`). */
  toolId: string;
  active: Dataset | null;
  /** The shared range is X values only (Curve Fit's Global fit: a row range is a per-series override). */
  xOnly?: boolean;
  /** Mode-specific controls, above the footer. */
  extras?: ReactNode;
  /** Tool-specific lines at the bottom (Curve Fit's "extend the curve" toggle). */
  footer?: ReactNode;
  testId?: string;
  /** Why a drag on the main plot (and every offer read off it) cannot fill this tool's X range: the plot's X is not
   *  the column the tool reads. Set, the plot-driven controls are disabled with this as their tooltip. */
  dragDisabled?: string;
  /** The name of the column the tool's X range is read on, shown on the typed X boxes. */
  xName?: string;
  /** A narrowing the tool applies on top of this range (the Peak analyzer's step-1 X window), said in the header so the
   *  section never reads "all data" while the tool analyses less. */
  narrowedBy?: string | null;
}

export default function AnalysisRangeSection({ toolId, active, noun = "Range", rowsOnly = false, xOnly = false, extras, footer, testId, dragDisabled: tool, xName, narrowedBy }: AnalysisRangeSectionProps) {
  // With X and Y exchanged the plot's horizontal axis shows a Y column: a drag would fill the X boxes with Y values.
  // The rule is the section's own, for every tool; it also draws no edge lines.
  const exchanged = useApp((s) => s.exchangeXY);
  const yShown = useApp((s) => s.yKeys?.[0]);
  const dragDisabled = exchanged && active && !rowsOnly
    ? `the graph's horizontal axis shows ${yShown === undefined ? "the Y values" : columnName(active, yShown)} (Exchange X and Y axes)`
    : tool;
  const r = useAnalysisRange(toolId, active, { noun, rowsOnly, edgesOff: !!dragDisabled });
  const [open, setOpen] = useState(false);
  // A reopened result's saved range was refused: "Whole data" is the way to run on every row anyway.
  const refused = useRangeReplayBlock((state) => !!state.blocked[toolId]);
  const [mode, setMode] = useState<"x" | "rows">(rowsOnly || r.rowRange ? "rows" : "x");
  const [xLo, setXLo] = useState(text(r.range?.lo));
  const [xHi, setXHi] = useState(text(r.range?.hi));
  const [rowFrom, setRowFrom] = useState(text(r.rowRange?.from, 1));
  const [rowTo, setRowTo] = useState(text(r.rowRange?.to, 1));
  // A range written from the boxes with an end left empty: that end stays empty in its box (it means the data's edge).
  const typed = useRef<{ lo: number; hi: number; blankLo: boolean; blankHi: boolean } | null>(null);
  const boxes = (): [string, string] => {
    const t = typed.current;
    const mine = !!t && !!r.range && r.range.lo === t.lo && r.range.hi === t.hi;
    if (!mine) typed.current = null;
    return [mine && t.blankLo ? "" : text(r.range?.lo), mine && t.blankHi ? "" : text(r.range?.hi)];
  };
  const headline = !narrowedBy ? r.label : r.label.endsWith(": all data") ? `${noun}: ${narrowedBy}` : `${r.label} · ${narrowedBy}`;
  const moved = useRangeEdgeUndo(() => lastEdgeMove(toolId, r.range) !== null);
  // The window last clicked or typed in is the focused range tool (a new window is the newest). Listening on
  // the document survives the window being re-parented (docking, a portal) after this section mounts.
  useEffect(() => {
    focusRangeTool(toolId);
    const inside = (e: Event) => {
      // The classic frame carries data-tool-window, the windowed layout's frame data-wl-window="tool:<id>".
      if (isElement(e.target) && e.target.closest(`[data-tool-window="${CSS.escape(toolId)}"], [data-wl-window="${CSS.escape(`tool:${toolId}`)}"]`)) focusRangeTool(toolId);
    };
    const offDown = listenEachDocument("mousedown", inside, true); // the tool may be in a window of its own
    const offFocus = listenEachDocument("focusin", inside);
    return () => (offDown(), offFocus());
  }, [toolId]);
  // A drag of the plot's range handles shows in the boxes as it goes, and they go back to the stored range when it ends (Esc leaves it as it was).
  const live = useRangeDrag((state) => (state.live?.toolId === toolId ? state.live : null));
  const showStored = useEffectEvent(() => {
    const [a, b] = boxes();
    setXLo(a);
    setXHi(b);
  });
  const liveLo = live?.lo;
  const liveHi = live?.hi;
  useEffect(() => {
    if (liveLo !== undefined && liveHi !== undefined) {
      setXLo(text(Number(liveLo.toPrecision(6))));
      setXHi(text(Number(liveHi.toPrecision(6))));
    } else showStored();
  }, [liveLo, liveHi]);
  // A change from outside the boxes (a drag, an offer, a template, Whole data) shows in them.
  const storedLo = r.range?.lo;
  const storedHi = r.range?.hi;
  useEffect(() => showStored(), [storedLo, storedHi]);
  const storedFrom = r.rowRange?.from;
  const storedTo = r.rowRange?.to;
  useEffect(() => {
    setRowFrom(text(storedFrom, 1));
    setRowTo(text(storedTo, 1));
    if (storedFrom !== undefined) setMode("rows");
  }, [storedFrom, storedTo]);
  const hasRows = !!r.rowRange;
  useEffect(() => {
    if (storedLo !== undefined && !hasRows && !rowsOnly) setMode("x");
  }, [storedLo, storedHi, hasRows, rowsOnly]);

  // A tool that gains an X role after it opened (Fit model once it has a continuous predictor) starts on X values.
  // Only then: emptying the row boxes later must not switch them away.
  const startOnX = useEffectEvent(() => {
    if (!hasRows) setMode("x");
  });
  useEffect(() => {
    if (!rowsOnly) startOnX();
  }, [rowsOnly]);

  if (!active || !r.item) return null;
  const sheetRows = active.data.time.length;
  const typedX = (lo: string, hi: string) => {
    setXLo(lo);
    setXHi(hi);
    if (lo.trim() === "" && hi.trim() === "") return r.clearX();
    // A blank end is the data's edge (the boxes' "first" / "last"), so a lower limit alone is a range.
    const a = lo.trim() === "" ? r.extent?.[0] : Number(lo);
    const b = hi.trim() === "" ? r.extent?.[1] : Number(hi);
    if (a !== undefined && b !== undefined && Number.isFinite(a) && Number.isFinite(b)) {
      typed.current = { lo: a, hi: b, blankLo: lo.trim() === "", blankHi: hi.trim() === "" };
      r.setX(a, b);
    }
  };
  const typedRows = (from: string, to: string) => {
    setRowFrom(from);
    setRowTo(to);
    if (from.trim() === "" && to.trim() === "") return r.clearRows();
    if (from.trim() !== "" && to.trim() !== "" && Number.isInteger(Number(from)) && Number.isInteger(Number(to))) r.setRows(Number(from) - 1, Number(to) - 1);
  };
  // A row window is by position, "rows 11 to 40 of the sheet it runs on": a batch of several worksheets reads it on each one
  // (lib/batchRowWindow). Only a tool that says it reads X values alone (`xOnly`) has no Rows.
  const rowsAllowed = !xOnly || rowsOnly;
  const shown = rowsOnly ? "rows" : mode;
  const pending = (shown === "x" ? [xLo, xHi] : [rowFrom, rowTo]).some((v) => v.trim() !== "");
  const unapplied = !live && pending && (shown === "x"
    ? !(r.range && (xLo.trim() === "" || String(r.range.lo) === xLo.trim()) && (xHi.trim() === "" || String(r.range.hi) === xHi.trim()))
    : !(r.rowRange && String(r.rowRange.from + 1) === rowFrom.trim() && String(r.rowRange.to + 1) === rowTo.trim()));

  return (
    <section className="qzk-fit-range" aria-label={noun} style={{ marginTop: 4 }}>
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)}
        style={{ background: "none", border: "none", padding: 0, display: "flex", gap: 6, color: "var(--text)", font: "inherit", textAlign: "left" }}
        data-testid={testId ?? `${toolId}-range`}>
        <span aria-hidden>{open ? <Icon d={CHEVRON_DOWN} /> : <Icon d={CHEVRON_RIGHT} />}</span>
        <span>{headline}</span>
      </button>
      {r.problem && <div role="alert" style={{ ...note, color: "var(--danger)" }}>{r.problem}</div>}
      {refused && <div style={note}>The saved range was refused: choose another range, or “Whole data” to run on every row.</div>}
      {open && (
        <div style={{ maxHeight: "40vh", overflowY: "auto" }}>
          {!rowsOnly && (
            <div style={box} role="group" aria-label="Range kind">
              <Button size="sm" variant="ghost" pressed={mode === "x"} onClick={() => setMode("x")}>X values</Button>
              <Button size="sm" variant="ghost" pressed={mode === "rows"} disabled={!rowsAllowed}
                title={rowsAllowed ? "Worksheet row numbers, 1-based, ends included (a batch of worksheets reads the same rows of each)" : "This tool reads X values only"}
                onClick={() => setMode("rows")}>Rows</Button>
            </div>
          )}
          {shown === "x"
            ? <Pair label="X" shown={xName ? `X (${xName})` : "X"} lo={xLo} hi={xHi} step="any" onChange={typedX} />
            : <Pair label="Row" lo={rowFrom} hi={rowTo} step="1" onChange={typedRows} />}
          {unapplied && !r.problem && <div style={note}>Not applied yet: enter a number.</div>}
          {shown === "x" && <div style={note}>Leave an end empty to start or stop at the edge of the data.</div>}
          <div style={box}>
            {!rowsOnly && <Button size="sm" disabled={!!dragDisabled} title={dragDisabled ?? "Drag across the data on the main plot; the X From / To boxes take the drag"} onClick={r.arm}>Drag on plot</Button>}
            {r.armed && <span role="status" style={note}>Drag across the data on the graph… <Button size="sm" variant="ghost" onClick={r.cancel}>Cancel</Button></span>}
            {!rowsOnly && <Button size="sm" variant="ghost" disabled={!r.visible || !!dragDisabled} title={dragDisabled ?? (r.visible ? "Use the X range the graph shows now" : "The graph shows all the data")} onClick={r.useVisible}>Use visible range</Button>}
            {moved && <Button size="sm" variant="ghost" title="Put the range back where it was before the last drag of an edge line" onClick={() => undoRangeEdgeMove(toolId)}>Undo edge move</Button>}
            <Button size="sm" variant="ghost" disabled={!r.range && !r.rowRange && !r.item.rowIds && !refused}
              title={refused ? "Run on every row instead of the saved range that no longer fits" : undefined}
              onClick={() => { r.clear(); useRangeReplayBlock.getState().release(toolId); }}>Whole data</Button>
          </div>
          {dragDisabled && <div role="note" data-testid={`${toolId}-range-why`} style={note}>{`Drag on plot and Use visible range are off: ${dragDisabled}.`}</div>}
          {r.offers.length > 0 && (
            <div style={box}>
              {r.offers.map((offer) => <Button key={offer.label} size="sm" variant="ghost" disabled={!!dragDisabled} title={dragDisabled} onClick={offer.apply}>{offer.label}</Button>)}
            </div>
          )}
          {extras}
          {footer}
          <div style={note}>{sheetRows.toLocaleString()} rows in this worksheet. Excluded rows stay out of the analysis.</div>
        </div>
      )}
    </section>
  );
}
