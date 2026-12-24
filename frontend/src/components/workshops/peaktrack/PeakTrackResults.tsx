// Peak tracking — the tracked-position plot, the positions table and "Add to
// Library".

import { useMemo } from "react";

import { EXTENSION } from "../../../lib/nameTail";

import { Button } from "../../primitives";
import { DataTable } from "../../primitives/DataTable";
import { xyPayload } from "../seriesshared/xyPayload";
import SmallUPlot from "../SmallUPlot";
import { OutOfDateNote } from "../workbench/WorkbenchParts";
import { baselineNote, widthAtLimit } from "./peakTrack";
import type { PeakTrackState } from "./usePeakTrack";

// Five figures: the columns fit the window, and the Library table keeps every digit.
const cell = (v: number | null | undefined) => (v == null ? "—" : String(Number(v.toPrecision(5))));

export default function PeakTrackResults({ c }: { c: PeakTrackState }) {
  const run = c.run;
  const plot = useMemo(
    () => run && xyPayload(
      run.scans.map((s) => s.at),
      [{ label: "Position", values: run.res.center }],
      run.seriesLabel, run.unit, c.xUnit,
    ),
    [run, c.xUnit],
  );
  if (!run || !plot) return null;
  const found = run.res.found.filter(Boolean).length;
  const problems = [
    ...run.skipped,
    ...run.scans.flatMap((s, i) => (run.res.found[i] ? [] : [`${s.name}: ${run.res.reason[i]}`])),
    ...widthAtLimit(run.scans, run.res, run.settings),
  ];
  const withUnit = (label: string, unit: string) => (unit ? `${label} (${unit})` : label);
  return (
    <div style={{ marginTop: 10 }}>
      {c.stale && <OutOfDateNote block>the scans or settings changed after this run. Track again before adding it.</OutOfDateNote>}
      <div role="status" className="qzk-ds-meta">Peak found in {found} of {run.scans.length} scans.</div>
      <div className="qzk-ds-meta">{baselineNote(run.scans, run.res, run.settings)}</div>
      {found > 0 && <SmallUPlot payload={plot} label={`tracked ${c.xName} position`} height={160} compact />}
      <div role="region" aria-label="tracked positions" className="qzk-nowrap-table qzk-dense-table" style={{ maxHeight: 220, overflow: "auto", marginTop: 6 }}>
        {/* In Library order the scan number says nothing: the dataset name leads instead. */}
        <DataTable
          columns={[run.settings["orderBy"] ? withUnit(run.seriesLabel, run.unit) : "scan", withUnit("position", c.xUnit), withUnit("FWHM", c.xUnit), withUnit("height", c.yUnit), "R²"]}
          rows={run.scans.map((s, i) => [
            <span key={s.id} title={s.name}>{run.settings["orderBy"] ? cell(s.at) : s.name.replace(EXTENSION, "")}</span>,
            run.res.center[i] == null ? "—" : `${cell(run.res.center[i])} ± ${run.res.centerErr[i] == null ? "—" : run.res.centerErr[i]!.toPrecision(2)}`,
            cell(run.res.fwhm[i]), cell(run.res.height[i]), run.res.R2[i] == null ? "—" : run.res.R2[i]!.toFixed(4),
          ])}
        />
      </div>
      {problems.length > 0 && (
        <ul aria-label="scan problems" style={{ margin: "4px 0 0", paddingLeft: 16, userSelect: "text" }}>
          {problems.map((p) => <li key={p}>{p}</li>)}
        </ul>
      )}
      <div style={{ marginTop: 8 }}>
        <Button size="sm" disabled={c.stale} title={c.stale ? "Track again: the inputs changed." : "One row per scan: position, height, FWHM, area and R²."} onClick={c.save}>
          Add to Library
        </Button>
      </div>
    </div>
  );
}
