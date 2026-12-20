// Hysteresis workshop: a worksheet that holds SEVERAL loops (the 2 K, 4 K and 6 K loops of one file, or the same
// loop cycled). One row per loop, each analysed on its own rows, so no branch pair ever mixes two loops. The table
// is the deliverable: Hc / Mr / Ms against the held level (temperature), savable as one Library result.

import { useState } from "react";

import { DataTable } from "../../primitives/DataTable";
import { Button } from "../../primitives";
import { analysisDataFingerprint } from "../../../lib/analysisResultFreshness";
import { byLevelBatchResult } from "../../../lib/byLevelBatchResult";
import { fmtNum } from "../../../lib/format";
import { loopCells, loopLabel } from "../../../lib/hysteresisLoopRows";
import type { Dataset } from "../../../lib/types";
import { registerAnalysisResult } from "../../../store/analysisResultActions";
import { analysisBatchRuntime } from "../../../store/analysisSelection";
import { nextAnalysisResultId } from "../../../store/idSeq";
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
  const headers = [`|Hc|${unitSuffix(hUnit)}`, `|Mr|${unitSuffix(mUnit)}`, `|Ms|${unitSuffix(mUnit)}`, "Squareness", `Loop area${hUnit && mUnit ? ` (${hUnit}·${mUnit})` : ""}`, "Notes"];
  // The panel is narrow: label and the four numbers read first; loop area is in the saved table, notes follow as lines.
  const rows = loops.loops.map((loop) => [
    loopLabel(loop, loops.units), ...loopCells(loop).slice(0, 4).map((cell) => (typeof cell === "number" ? fmtNum(cell) : cell ?? "")),
  ]);
  const notes = loops.loops.flatMap((loop) => {
    const note = loopCells(loop)[5];
    return typeof note === "string" && note !== "" ? [`${loopLabel(loop, loops.units)}: ${note}`] : [];
  });

  const save = (): void => {
    const result = byLevelBatchResult({
      id: nextAnalysisResultId(), createdAt: new Date().toISOString(), toolId: "hysteresis", label: "Hysteresis loops",
      datasetId: active.id, sourceFingerprint: analysisDataFingerprint(active),
      byColumn: { index: -1, label: "Loop" }, byColumnIsText: true, headers: headers.slice(0, 5),
      rows: loops.loops.map((loop) => ({
        label: loopLabel(loop, loops.units), n: loop.n, error: loop.error,
        values: loopCells(loop).slice(0, 5).map((cell) => (typeof cell === "number" || cell === null ? cell : String(cell))),
      })),
      omittedLevels: 0,
      parameters: { hUnit, mUnit, loopBackgroundRemoved: background },
    });
    if (typeof result === "string") { analysisBatchRuntime().setStatus(`Hysteresis loops not saved: ${result}`); return; }
    analysisBatchRuntime().recordHistory("save hysteresis loops");
    registerAnalysisResult(result);
    setSaved(true);
    analysisBatchRuntime().setStatus(`Hysteresis loops saved: ${loops.loops.length} loops — the result is in the Library`);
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
      <DataTable columns={["Loop", ...headers.slice(0, 4)]} rows={rows} />
      {notes.map((note) => <p key={note} className="qzk-ds-meta" style={{ color: "var(--warn, #c90)" }}>{note}</p>)}
      <div style={{ marginTop: 8 }}>
        <Button size="sm" disabled={saved} onClick={save} title="Save this table as one Library result.">
          {saved ? "Saved" : "Save loop table"}
        </Button>
      </div>
    </section>
  );
}
