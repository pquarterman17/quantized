// Small-angle scattering — the result: headline, notes, figure, table and the actions that
// take it out of the window (Add to Library, Copy table, Save table). View over useSans.

import { useMemo } from "react";

import { Button } from "../../primitives";
import { DataTable } from "../../primitives/DataTable";
import { copyText } from "../../../lib/clipboard";
import { saveBlob } from "../../../lib/download";
import { fmtNum as fmt } from "../../../lib/format";
import { useApp } from "../../../store/useApp";
import SmallUPlot from "../SmallUPlot";
import { lengthUnit, qLabel } from "./sansInput";
import { derivedPayload, guinierPayload, guinierResidualPayload, powerLawPayload } from "./sansPlots";
import { guinierRows, powerRows, rowsToCells, rowsToText, type SansRow } from "./sansTable";
import type { SansState } from "./useSans";

const pm = (v: number | null | undefined, e: number | null | undefined): string =>
  `${fmt(v)}${e === null || e === undefined ? "" : ` ± ${fmt(e)}`}`;

export default function SansResults({ s }: { s: SansState }) {
  const run = s.run;
  const setStatus = useApp((a) => a.setStatus);
  const view = useMemo(() => {
    if (!run) return null;
    if (run.mode === "guinier") {
      const r = run.res;
      return {
        head: `${r.size_name} = ${pm(r.size, r.size_err)} ${lengthUnit(s.qUnit)}, ${r.intercept_name} = ${pm(r.i0, r.i0_err)}`,
        notes: [...r.warnings, ...r.notes],
        reading: "",
        payload: guinierPayload(r, run.data.q, run.data.i, s.qUnit),
        second: guinierResidualPayload(r, s.qUnit),
        label: `Guinier plot, ${r.size_name} ${fmt(r.size)}`,
        rows: guinierRows(r, s.qUnit, s.iUnit),
      };
    }
    if (run.mode === "power") {
      const r = run.res;
      return {
        head: `n = ${r.exponent_fixed ? fmt(r.exponent) : pm(r.exponent, r.exponent_err)}, P = ${pm(r.constant, r.constant_err)}, B = ${pm(r.background, r.background_fitted ? r.background_err : null)}`,
        notes: r.warnings,
        reading: r.reading,
        payload: powerLawPayload(r, run.data.q, run.data.i, s.qUnit),
        second: null,
        label: `Power law fit, exponent ${fmt(r.exponent)}`,
        rows: powerRows(r, s.qUnit, s.iUnit),
      };
    }
    return {
      head: `${run.res.name} plot, ${run.res.x.length} points`,
      notes: run.res.slit_smeared ? ["These data are slit smeared (dQl). The plot shows the smeared curve; it is not desmeared."] : [],
      reading: "",
      payload: derivedPayload(run.res),
      second: null,
      label: run.res.name,
      rows: null as SansRow[] | null,
    };
  }, [run, s.qUnit, s.iUnit]);

  if (!run || !view) return null;
  const rows = view.rows;
  const copy = async (): Promise<void> => {
    if (!rows) return;
    setStatus((await copyText(rowsToText(rows, "\t"))) ? "copied the table" : "could not copy the table");
  };
  const save = (): void => {
    if (rows) saveBlob(new Blob([rowsToText(rows, ",")], { type: "text/csv" }), `sans-${run.mode}-table.csv`);
  };

  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ fontVariantNumeric: "tabular-nums", fontSize: "var(--font-size-lg, 15px)" }} data-testid="sans-headline">{view.head}</div>
      {view.notes.map((w) => (
        <div key={w} className="qzk-ds-meta" role="status" style={{ marginTop: 6, color: "var(--warn)" }}>{w}</div>
      ))}
      {view.reading && <div className="qzk-ds-meta" style={{ marginTop: 6 }}>{view.reading}</div>}
      <div style={{ marginTop: 10 }}>
        <SmallUPlot payload={view.payload} label={view.label} height={230} />
      </div>
      {view.second && <div style={{ marginTop: 6 }}><SmallUPlot payload={view.second} label="Guinier residuals" height={110} compact /></div>}
      {rows && (
        <div style={{ marginTop: 10 }}>
          <DataTable columns={["quantity", "value", "± error", "unit"]} rows={rowsToCells(rows)} />
        </div>
      )}
      {run.mode === "guinier" && run.res.weighted === false && (
        <div className="qzk-ds-meta" style={{ marginTop: 6 }}>No errors were given, so ± comes from the scatter of the points about the line.</div>
      )}
      {run.mode === "guinier" && run.res.chi2_red !== null && run.res.size_err_scaled !== null && run.res.size_err_scaled !== run.res.size_err && (
        <div className="qzk-ds-meta" style={{ marginTop: 6 }}>
          If the errors are too small, the radius error would be about {fmt(run.res.size_err_scaled)} {lengthUnit(s.qUnit)} (scaled by the reduced chi-squared).
        </div>
      )}
      <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
        <Button size="sm" disabled={!!s.addDisabledReason} title={s.addDisabledReason ?? "Add the plotted curve as a worksheet, to graph and export"} onClick={s.addToLibrary}>
          → Library
        </Button>
        {rows && <Button size="sm" onClick={() => void copy()}>Copy table</Button>}
        {rows && <Button size="sm" onClick={save}>Save table (CSV)</Button>}
      </div>
      <div className="qzk-helptext" style={{ marginTop: 8 }}>
        {`Q in ${qLabel(s.qUnit)}. Sphere, shell and cylinder form-factor models are in Curve fit (category SANS); they are not smeared by the instrument resolution.`}
      </div>
    </div>
  );
}
