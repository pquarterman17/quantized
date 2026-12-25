// The "Grid" tab of the Panels window, "Arrange panels in a grid" (plan item 57, row P85): the rows and columns of an imported page with a width / height ratio each, the
// gaps and margins, and for every panel its row, column and how many rows and columns it spans. A small picture of the page shows
// the result before Apply; Apply writes the frames as places (`PanelView.place`), the window's one undo step, so the screen, the export and
// "Origin's place" treat them like any dragged panel. The grid itself is not saved; the places are. Mounted in the lazy host.

import { useMemo, useState } from "react";

import { spatialPanelsOf } from "../../../lib/composition";
import { gridIssue, guessGrid, layoutGrid, MAX_TRACKS, parseRatios, type GridCell, type GridSpec } from "../../../lib/panelGridLayout";
import { panelRangeKey } from "../../../lib/panelKey";
import { arrangeRefusal, placeOfRect, type PlaceRect } from "../../../lib/panelPlace";
import { resolveSpatialViews } from "../../../lib/panelViews";
import { setPanelPlaces } from "../../../store/panelArrange";
import { useApp } from "../../../store/useApp";
import { usePanelsTabHandle, type PanelsTabProps } from "./panelsTabHandle";
import { Button } from "../../primitives/ButtonSelect";

/** Gaps under these leave no room for the numbers and titles that stand between two frames (about 6 pt text on a letter page). */
const MIN_GAP_Y = 0.06;
const MIN_GAP_X = 0.08;
const pct = (v: number) => String(Math.round(v * 1e6) / 1e4);
const list = (a: number[]) => a.map((v) => String(Math.round(v * 1e4) / 1e4)).join(", ");
const ones = (v: string) => { const k = Number(v); return Number.isInteger(k) && k >= 1 && k <= MAX_TRACKS ? Array(k).fill(1).join(", ") : null; };
const cell = (c: GridCell) => [c.row + 1, c.col + 1, c.rowSpan, c.colSpan].map(String);

type Model = { key: string; index: number; base: PlaceRect; shown: PlaceRect }[];

export default function PanelGridTab(props: PanelsTabProps) {
  const composition = useApp((s) => s.composition);
  const panelViews = useApp((s) => s.panelViews);
  const datasets = useApp((s) => s.datasets);
  // the panels that stand on their own (an inset keeps its place inside its parent's frame), as drawn now
  const model = useMemo((): Model | null => {
    const base = spatialPanelsOf(composition);
    if (!base || arrangeRefusal(base)) return null;
    const shown = resolveSpatialViews(base, panelViews);
    const items = base.flatMap((p, i) => (p.inset || !datasets.some((d) => d.id === p.datasetId) || !shown[i].pageRect ? [] : [{ key: panelRangeKey(p, i), index: i, base: placeOfRect(p.pageRect!), shown: placeOfRect(shown[i].pageRect!) }]));
    return items.length ? items : null;
  }, [composition, panelViews, datasets]);
  if (!model) return <p className="qzk-analysis-input-issue warning" role="status">Arrange panels in a grid needs an imported page whose panels all have a decoded place.</p>;
  return <GridForm model={model} {...props} />;
}

function GridForm({ model, session: inSession, handle }: PanelsTabProps & { model: Model }) {
  const guess = useMemo(() => guessGrid(model.map((m) => m.shown)), [model]);
  const [colRatios, setColRatios] = useState<string | null>(null);
  const [rowRatios, setRowRatios] = useState<string | null>(null);
  const [rows, setRows] = useState<string | null>(null);
  const [cols, setCols] = useState<string | null>(null);
  const [num, setNum] = useState<Record<string, string>>({});
  const [cells, setCells] = useState<string[][] | null>(null);
  const [issue, setIssue] = useState("");

  const n = (name: string, g: number) => num[name] ?? pct(g);
  const nRows = Number(rows ?? guess.spec.rows);
  const nCols = Number(cols ?? guess.spec.cols);
  const rowsText = rowRatios ?? list(guess.spec.rowRatios);
  const colsText = colRatios ?? list(guess.spec.colRatios);
  const cellRows = cells ?? guess.cells.map(cell);
  // everything typed, read back: null with a reason when something does not read
  const read = (): { spec: GridSpec; cells: GridCell[] } | string => {
    const f = (name: string, g: number) => Number(n(name, g)) / 100;
    const rr = Number.isInteger(nRows) && nRows >= 1 && nRows <= MAX_TRACKS ? parseRatios(rowsText, nRows) : null;
    const cr = Number.isInteger(nCols) && nCols >= 1 && nCols <= MAX_TRACKS ? parseRatios(colsText, nCols) : null;
    if (!Number.isInteger(nRows) || !Number.isInteger(nCols) || nRows < 1 || nCols < 1 || nRows > MAX_TRACKS || nCols > MAX_TRACKS) return `a grid has 1 to ${MAX_TRACKS} rows and columns`;
    if (!rr) return `the row ratios must be ${nRows} positive numbers, e.g. ${Array(nRows).fill(1).join(", ")}`;
    if (!cr) return `the column ratios must be ${nCols} positive numbers, e.g. ${Array(nCols).fill(1).join(", ")}`;
    const spec: GridSpec = {
      rows: nRows, cols: nCols, rowRatios: rr, colRatios: cr,
      gapX: f("gx", guess.spec.gapX), gapY: f("gy", guess.spec.gapY),
      margin: { left: f("ml", guess.spec.margin.left), top: f("mt", guess.spec.margin.top), right: f("mr", guess.spec.margin.right), bottom: f("mb", guess.spec.margin.bottom) },
    };
    const cs: GridCell[] = [];
    for (const c of cellRows) {
      const v = c.map(Number);
      if (!v.every((x) => Number.isFinite(x))) return "row, column and the spans must be numbers";
      cs.push({ row: v[0] - 1, col: v[1] - 1, rowSpan: v[2], colSpan: v[3] });
    }
    const bad = gridIssue(spec, cs);
    return bad ?? { spec, cells: cs };
  };
  const got = read();
  const laid = typeof got === "string" ? null : layoutGrid(got.spec, got.cells);
  const reset = () => { setRows(null); setCols(null); setRowRatios(null); setColRatios(null); setNum({}); setCells(null); setIssue(""); };
  const apply = (): boolean => {
    if (typeof got === "string" || !laid) { setIssue(`Not applied: ${got as string}.`); return false; }
    const r = inSession(() => setPanelPlaces(model.map((m, i) => ({ key: m.key, rect: laid[i], base: m.base })), "arrange panels in a grid"));
    if (!r.ok) { setIssue(`Not applied: ${r.reason}.`); return false; }
    reset();
    return true;
  };
  usePanelsTabHandle(handle, apply, rows !== null || cols !== null || rowRatios !== null || colRatios !== null || cells !== null || Object.keys(num).length > 0);
  const setCell = (i: number, j: number, v: string) => setCells(cellRows.map((c, a) => (a === i ? c.map((x, b) => (b === j ? v : x)) : c)));
  const asked = (nRows !== guess.spec.rows || nCols !== guess.spec.cols) && cells === null;
  const field = (label: string, name: string, g: number) => (
    <label className="qzk-field-lbl" style={{ display: "grid", gridTemplateColumns: "92px 56px", alignItems: "center", gap: 6 }}>
      <span>{label}</span>
      <input className="qz-input qz-num" aria-label={label} value={n(name, g)} onChange={(e) => setNum({ ...num, [name]: e.target.value })} />
    </label>
  );
  const pic = (rects: readonly PlaceRect[], color: string, dash?: string) => rects.map((r, i) => <rect key={i} x={r[0] * 100} y={r[1] * 100} width={r[2] * 100} height={r[3] * 100} fill="none" stroke={color} strokeWidth={0.6} strokeDasharray={dash} />);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, maxWidth: "100%" }}>
      <div className="qzk-helptext" role="note">Rows and columns of the page with a ratio each; a panel may span several of either. Apply puts every panel's frame (the plot area, axes outside it) where the grid says; insets stay in their panel. Percent are of the page's width (columns, left and right) or height (rows, top and bottom).</div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 100px", gap: 10 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          <label className="qzk-field-lbl" style={{ display: "grid", gridTemplateColumns: "64px 44px 1fr", alignItems: "center", gap: 6 }}>
            <span>Rows</span>
            <input className="qz-input qz-num" aria-label="Rows" value={rows ?? String(guess.spec.rows)} onChange={(e) => { setRows(e.target.value); setRowRatios(ones(e.target.value)); setCells(null); }} />
            <input className="qz-input qz-num" aria-label="Row heights" title="Height ratio of each row, top to bottom" value={rowsText} onChange={(e) => setRowRatios(e.target.value)} />
          </label>
          <label className="qzk-field-lbl" style={{ display: "grid", gridTemplateColumns: "64px 44px 1fr", alignItems: "center", gap: 6 }}>
            <span>Columns</span>
            <input className="qz-input qz-num" aria-label="Columns" value={cols ?? String(guess.spec.cols)} onChange={(e) => { setCols(e.target.value); setColRatios(ones(e.target.value)); setCells(null); }} />
            <input className="qz-input qz-num" aria-label="Column widths" title="Width ratio of each column, left to right" value={colsText} onChange={(e) => setColRatios(e.target.value)} />
          </label>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4 }}>
            {field("Gap, columns %", "gx", guess.spec.gapX)}
            {field("Gap, rows %", "gy", guess.spec.gapY)}
            {field("Margin left %", "ml", guess.spec.margin.left)}
            {field("Margin right %", "mr", guess.spec.margin.right)}
            {field("Margin top %", "mt", guess.spec.margin.top)}
            {field("Margin bottom %", "mb", guess.spec.margin.bottom)}
          </div>
        </div>
        <svg viewBox="-1 -1 102 102" width={100} height={100} role="img" aria-label="The page with the grid's frames (solid) over where the panels stand now (dashed)" style={{ border: "1px solid var(--text-faint)" }}>
          {pic(model.map((m) => m.shown), "var(--text-faint)", "2 1.5")}
          {laid && pic(laid, "var(--accent)")}
          {laid && laid.map((r, i) => <text key={i} x={r[0] * 100 + 1.5} y={r[1] * 100 + 6} fontSize={6} fill="var(--accent)">{i + 1}</text>)}
        </svg>
      </div>
      <table className="qzk-table" style={{ fontSize: 12 }}>
        <thead><tr><th>Panel</th><th>Row</th><th>Column</th><th>Row span</th><th>Col span</th></tr></thead>
        <tbody>
          {model.map((m, i) => (
            <tr key={m.key}>
              <td>{m.index + 1}</td>
              {["Row", "Column", "Rows spanned", "Columns spanned"].map((h, j) => (
                <td key={h}><input className="qz-input qz-num" style={{ width: 48 }} aria-label={`Panel ${m.index + 1} ${h.toLowerCase()}`} value={cellRows[i]?.[j] ?? ""} onChange={(e) => setCell(i, j, e.target.value)} /></td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {typeof got !== "string" && (got.spec.rows > 1 && got.spec.gapY < MIN_GAP_Y ? <div className="qzk-helptext" role="note">{`Rows closer than ${MIN_GAP_Y * 100} % of the page's height leave no room for the upper panel's tick numbers and X title (panels that share one X axis may touch).`}</div> : null)}
      {typeof got !== "string" && got.spec.cols > 1 && got.spec.gapX < MIN_GAP_X ? <div className="qzk-helptext" role="note">{`Columns closer than ${MIN_GAP_X * 100} % of the page's width leave no room for the right panel's Y title and tick numbers.`}</div> : null}
      {asked && <div className="qzk-helptext" role="note">The grid size changed: check where each panel sits.</div>}
      {typeof got === "string" && <p className="qzk-analysis-input-issue warning" role="status">{`Cannot lay out: ${got}.`}</p>}
      {issue && <p className="qzk-analysis-input-issue warning" role="alert">{issue}</p>}
      <div>
        <Button type="button" title="Read the grid off where the panels stand now" onClick={reset}>From the page</Button>
      </div>
    </div>
  );
}
