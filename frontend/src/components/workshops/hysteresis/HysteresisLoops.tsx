// Hysteresis workshop: a worksheet that holds SEVERAL loops (the 2 K, 4 K and 6 K loops of one file, or the same
// loop cycled). One row per loop, each analysed on its own rows, so no branch pair ever mixes two loops. The table
// is the deliverable: Hc / Mr / Ms against the held level (temperature), savable as one Library result.

import { useState } from "react";

import { DataTable } from "../../primitives/DataTable";
import { Button } from "../../primitives";
import { analysisDataFingerprint } from "../../../lib/analysisResultFreshness";
import { byLevelBatchResult } from "../../../lib/byLevelBatchResult";
import { fmtNum } from "../../../lib/format";
import { HYSTERESIS_COLUMNS, hysteresisColumnValues, loopCells, loopLabel, loopLevel, summaryMetrics } from "../../../lib/hysteresisLoopRows";
import type { Dataset } from "../../../lib/types";
import { registerAnalysisResult } from "../../../store/analysisResultActions";
import { analysisBatchRuntime } from "../../../store/analysisSelection";
import { nextAnalysisResultId } from "../../../store/idSeq";
import { useApp } from "../../../store/useApp";
import { loopsPlotData } from "../../../lib/hysteresisLoopsPlot";
import { commitComputedOutput } from "../../../store/commitComputedOutput";
import AddToReportButton from "../windowreport/AddToReportButton";
import type { LoopsState } from "./useHysteresis";

interface Props {
  active: Dataset;
  loops: LoopsState;
  background: boolean;
  onBackground: (on: boolean) => void;
}

const unitSuffix = (unit: string) => (unit ? ` (${unit})` : "");

export default function HysteresisLoops({ active, loops, background, onBackground }: Props) {
  const [saved, setSaved] = useState(false);
  const { hUnit, mUnit } = loops;
  const level = loopLevel(loops.loops, loops.units);
  // Hc, Loop shift, Mr, Ms, Squareness, Loop area; the panel is narrow, so loop area is in the saved table only.
  const headers = [
    `Hc${unitSuffix(hUnit)}`, `Loop shift${unitSuffix(hUnit)}`, `Mr${unitSuffix(mUnit)}`, `Ms${unitSuffix(mUnit)}`, "Squareness",
    `Loop area${hUnit && mUnit ? ` (${hUnit}·${mUnit})` : ""}`,
  ];
  const rows = loops.loops.map((loop) => [
    loopLabel(loop, loops.units), ...loopCells(loop).slice(0, 5).map((cell) => (typeof cell === "number" ? fmtNum(cell) : cell ?? "")),
  ]);
  const notes = loops.loops.flatMap((loop) => {
    const note = loopCells(loop)[6];
    return typeof note === "string" && note !== "" ? [`${loopLabel(loop, loops.units)}: ${note}`] : [];
  });

  const save = (): void => {
    const result = byLevelBatchResult({
      id: nextAnalysisResultId(), createdAt: new Date().toISOString(), toolId: "hysteresis", label: "Hysteresis loops",
      datasetId: active.id, sourceFingerprint: analysisDataFingerprint(active),
      byColumn: { index: -1, label: "Loop" }, byColumnIsText: true, headers: [...(level ? [level.label] : []), ...HYSTERESIS_COLUMNS],
      rows: loops.loops.map((loop, index) => ({
        label: loopLabel(loop, loops.units), n: loop.n, error: loop.error,
        values: [
          ...(level ? [level.values[index] ?? null] : []),
          ...hysteresisColumnValues(summaryMetrics(loop), hUnit, mUnit),
        ],
      })),
      omittedLevels: 0,
      parameters: {
        hUnit, mUnit, loopBackgroundRemoved: background,
        // The level is a number beside the text label: the Hc, Mr, Ms trend figures read it as their X.
        ...(level ? { hysteresisTrend: { label: level.name, unit: level.unit, column: level.label, source: "loop table" } } : {}),
      },
    });
    if (typeof result === "string") { analysisBatchRuntime().setStatus(`Hysteresis loops not saved: ${result}`); return; }
    analysisBatchRuntime().recordHistory("save hysteresis loops");
    registerAnalysisResult(result);
    setSaved(true);
    analysisBatchRuntime().setStatus(`Hysteresis loops saved: ${loops.loops.length} loops — the result is in the Library`);
  };

  // One click, never the default: the file's own plot stays as it is.
  const plotSeparately = (): void => {
    const data = loopsPlotData(loops.h, loops.m, loops.loops, {
      field: loops.fieldName, hUnit, moment: loops.momentName, mUnit, held: loops.units,
    });
    const outcome = commitComputedOutput({
      producer: { id: "hysteresis-loops-plot", label: "Hysteresis loops plot", version: 1 },
      sources: [{ id: active.id, computedOn: analysisDataFingerprint(active) }],
      settings: { loops: loops.loops.length },
      name: `${active.name.replace(/\.[^.]+$/, "")} (loops)`, data,
      derivedFrom: { datasetId: active.id, pipeline: "hysteresis-loops" },
      status: `${loops.loops.length} loops plotted separately, one colour and legend entry each`,
    });
    if (outcome.kind === "refused") { analysisBatchRuntime().setStatus(`Loops not plotted: ${outcome.reason}`); return; }
    // The Y title names the moment once; the legend names the levels.
    useApp.setState({ yAxisLabel: `${loops.momentName}${unitSuffix(mUnit)}` });
  };

  return (
    <section aria-label="Loops in this worksheet" data-testid="hysteresis-loops">
      <p className="qzk-ds-meta" role="status">
        <strong>{loops.loops.length} loops</strong> in this worksheet, each analysed on its own rows
        {loops.notes.length > 0 ? ` (${loops.notes.join(" ")})` : ""}. A single Hc / Mr / Ms for the whole file would pair
        branches of different loops, so none is shown.
      </p>
      <label className="qzk-ds-meta">
        <input type="checkbox" checked={background} onChange={(event) => { setSaved(false); onBackground(event.target.checked); }} />
        {" "}Remove each loop's own linear background first
      </label>
      <DataTable columns={["Loop", ...headers.slice(0, 5)]} rows={rows} />
      {notes.map((note) => <p key={note} className="qzk-ds-meta" style={{ color: "var(--warn, #c90)" }}>{note}</p>)}
      <div style={{ marginTop: 8 }}>
        <Button size="sm" disabled={saved} onClick={save} title="Save this table as one Library result.">
          {saved ? "Saved" : "Save loop table"}
        </Button>{" "}
        <AddToReportButton build={() => ({
          title: `Hysteresis loops - ${active.name}`, window: "hysteresis-loops", rows: [],
          tables: [{
            caption: `${loops.loops.length} loops, each analysed on its own rows`, columns: ["Loop", ...headers],
            rows: loops.loops.map((loop) => [loopLabel(loop, loops.units), ...loopCells(loop).slice(0, 6).map((c) => (typeof c === "number" || typeof c === "string" ? c : null))]),
          }],
          settings: [
            `${loops.loops.length} loops found in this worksheet${loops.notes.length > 0 ? ` (${loops.notes.join(" ")})` : ""}, each analysed on its own rows.`,
            `Remove each loop's own linear background first: ${background ? "yes" : "no"}.`,
          ],
          warnings: notes, source: { name: active.name }, draft: null, datasetId: active.id,
          refs: [{ kind: "dataset", id: active.id, name: active.name }],
        })} />{" "}
        <Button size="sm" onClick={plotSeparately} title="Add a worksheet with one series per loop, named by its level, so each loop has its own colour and legend entry.">
          Plot loops separately
        </Button>
      </div>
    </section>
  );
}
