// Small-angle scattering — the result: headline, notes, figure, table and the actions that
// take it out of the window (Add to Library, Copy table, Save table). View over useSans.

import { useMemo } from "react";

import { Button } from "../../primitives";
import { DataTable } from "../../primitives/DataTable";
import { copyText } from "../../../lib/clipboard";
import { csvBlob } from "../../../lib/csvCell";
import { saveBlob } from "../../../lib/download";
import { fmtNum as fmt } from "../../../lib/format";
import { useApp } from "../../../store/useApp";
import SmallUPlot from "../SmallUPlot";
import { lengthUnit, qLabel } from "./sansInput";
import { derivedPayload, guinierPayload, guinierResidualPayload, modelPayload, modelResidualPayload, powerLawPayload } from "./sansPlots";
import { rowsToCells, rowsToText } from "./sansTable";
import { sansHeadline, smearingLine } from "./sansHeadline";
import { sansRows, useSansActions } from "./useSansActions";
import { dqRange, resolutionWarnings } from "./sansResolution";
import { detachedNote } from "./sansOutput";
import type { SansState } from "./useSans";

export default function SansResults({ s }: { s: SansState }) {
  const run = s.run;
  const setStatus = useApp((a) => a.setStatus);
  const actions = useSansActions(s);
  const view = useMemo(() => {
    if (!run) return null;
    if (run.mode === "guinier") {
      const r = run.res;
      return {
        head: sansHeadline(run, s.qUnit, lengthUnit(s.qUnit)),
        notes: [...r.warnings, ...r.notes],
        reading: "",
        payload: guinierPayload(r, run.data.q, run.data.i, s.qUnit),
        second: guinierResidualPayload(r, s.qUnit),
        label: `Guinier plot, ${r.size_name} ${fmt(r.size)}`,
        rows: sansRows({ run, qUnit: s.qUnit, iUnit: s.iUnit }),
      };
    }
    if (run.mode === "power") {
      const r = run.res;
      return {
        head: sansHeadline(run, s.qUnit, lengthUnit(s.qUnit)),
        notes: [...r.warnings, ...resolutionWarnings(run.data, r.used_indices), ...detachedNote(run.data.q, run.data.i)],
        reading: r.describes_data === false ? "" : r.reading, // no reading of the slope of a fit that failed
        smear: smearingLine(r.smearing ?? "none", run.data.slit, qLabel(s.qUnit), dqRange(run.data, r.used_indices)),
        payload: powerLawPayload(r, run.data.q, run.data.i, s.qUnit),
        second: null,
        label: `Power law fit, exponent ${fmt(r.exponent)}`,
        rows: sansRows({ run, qUnit: s.qUnit, iUnit: s.iUnit }),
      };
    }
    if (run.mode === "model") {
      const r = run.res;
      return {
        head: sansHeadline(run, s.qUnit, lengthUnit(s.qUnit)),
        notes: [...r.warnings.filter((w) => !w.startsWith("Not smeared")), ...resolutionWarnings(run.data, r.used_indices), ...detachedNote(run.data.q, run.data.i)],
        reading: "",
        smear: smearingLine(r.smearing ?? "none", run.data.slit, qLabel(s.qUnit), dqRange(run.data, r.used_indices)),
        payload: modelPayload(r, run.data.q, run.data.i, s.qUnit),
        second: modelResidualPayload(r, run.data.q, s.qUnit),
        label: `${r.model} fit`,
        rows: sansRows({ run, qUnit: s.qUnit, iUnit: s.iUnit }),
      };
    }
    return {
      head: sansHeadline(run, s.qUnit, lengthUnit(s.qUnit)),
      notes: run.res.slit_smeared ? ["These data are slit smeared (dQl). The plot shows the smeared curve; it is not desmeared."] : [],
      reading: "",
      payload: derivedPayload(run.res),
      second: null,
      label: run.res.name,
      rows: null,
    };
  }, [run, s.qUnit, s.iUnit]);

  if (!run || !view) return null;
  const logAxes = run.mode === "power" || run.mode === "model";
  const rows = view.rows;
  const copy = async (): Promise<void> => {
    if (!rows) return;
    setStatus((await copyText(rowsToText(rows, "\t"))) ? "copied the table" : "could not copy the table");
  };
  const save = (): void => {
    if (rows) saveBlob(csvBlob(rowsToText(rows, ",")), `sans-${run.mode}-table.csv`);
  };

  return (
    <div style={{ marginTop: 12 }}>
      <div style={{ fontVariantNumeric: "tabular-nums", fontSize: "var(--font-size-lg, 15px)" }} data-testid="sans-headline">{view.head}</div>
      {view.notes.map((w) => (
        <div key={w} className="qzk-ds-meta" role="status" style={{ marginTop: 6, color: "var(--warn)" }}>{w}</div>
      ))}
      {"smear" in view && view.smear && <div className="qzk-ds-meta" style={{ marginTop: 6 }} data-testid="sans-smearing">{view.smear}</div>}
      {view.reading && <div className="qzk-ds-meta" style={{ marginTop: 6 }}>{view.reading}</div>}
      <div style={{ marginTop: 10 }}>
        <SmallUPlot payload={view.payload} label={view.label} height={230} xLog={logAxes} yLog={logAxes} />
      </div>
      {view.second && <div style={{ marginTop: 6 }}><SmallUPlot payload={view.second} label={run.mode === "model" ? "Model residuals" : "Guinier residuals"} height={150} xLog={run.mode === "model"} /></div>}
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
        <Button size="sm" title="Add the worksheet (once) and open an editable figure of it: data as points with error bars, the fit as a line" onClick={actions.openFigure}>
          Open as figure
        </Button>
        <Button size="sm" disabled={actions.reporting} title="Add the result, the table and the figure to a report" onClick={() => void actions.addToReport()}>
          Add to report
        </Button>
        {rows && <Button size="sm" onClick={() => void copy()}>Copy table</Button>}
        {rows && <Button size="sm" onClick={save}>Save table (CSV)</Button>}
      </div>
      <div className="qzk-helptext" style={{ marginTop: 8 }}>
        {`Q in ${qLabel(s.qUnit)}. The power law and the model fit are smeared by the resolution column picked above (dQ, or the slit length dQl); Guinier and the derived plots use the data as measured.`}
      </div>
    </div>
  );
}
