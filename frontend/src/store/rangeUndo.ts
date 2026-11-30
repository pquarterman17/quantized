// Undo and redo of a row insert or delete restore the analysis ranges the operation shifted (bug hunt 27, F1). The analysis
// selection (the owner's slot, each parked tool's slot, the offered ranges) is transient and outside the history snapshot, so
// `rowRangeShift` moved it in place and an undo put the sheet and the plot range back but left every tool's range shifted.
//
// A record is kept per row operation: the sheet array the history entry restores (`before`), the tools' row ranges for that
// worksheet before and after the shift. One subscription watches the sheet array: when undo puts `before` back, the recorded
// ranges come back; when redo puts the undone array back, the shifted ones do. Only the worksheet's own `rowRange` fields
// are written, so a range typed in between on another worksheet, or another field, is never touched.

import type { AnalysisSelection } from "../lib/analysisSelection";
import type { RowRange } from "../lib/rowRange";
import { useAnalysisSelection } from "./analysisSelection";
import { useApp } from "./useApp";

type Ranges = { tools: Record<string, (RowRange | null)[]>; offered: RowRange | undefined };
type Phase = { applied: true } | { applied: false; redoDatasets: unknown };
interface Record_ { datasetId: string; beforeDatasets: unknown; before: Ranges; after: Ranges; phase: Phase }

const log: Record_[] = [];
let watching = false;
const CAP = 50;

/** The worksheet's row range of every item in each tool's slot (owner and parked), by tool id. */
function readRanges(datasetId: string): Ranges {
  const { toolId, selection, parked, offeredRanges } = useAnalysisSelection.getState();
  const tools: Ranges["tools"] = {};
  const read = (id: string, held: AnalysisSelection | null | undefined) => {
    if (held) tools[id] = held.items.map((item) => (item.datasetId === datasetId ? item.rowRange ?? null : null));
  };
  if (toolId !== null) read(toolId, selection);
  for (const [id, held] of Object.entries(parked)) read(id, held);
  return { tools, offered: offeredRanges[datasetId] };
}

function writeRanges(datasetId: string, ranges: Ranges): void {
  const { toolId, selection, parked, offeredRanges } = useAnalysisSelection.getState();
  const put = (id: string, held: AnalysisSelection): AnalysisSelection => {
    const saved = ranges.tools[id];
    if (!saved || saved.length !== held.items.length) return held;
    return { ...held, items: held.items.map((item, i) => (item.datasetId === datasetId && saved[i] !== undefined ? { ...item, rowRange: saved[i] } : item)) };
  };
  const { [datasetId]: _held, ...otherOffers } = offeredRanges;
  useAnalysisSelection.setState({
    selection: toolId !== null && selection ? put(toolId, selection) : selection,
    parked: Object.fromEntries(Object.entries(parked).map(([id, held]) => [id, put(id, held)])),
    offeredRanges: ranges.offered ? { ...otherOffers, [datasetId]: ranges.offered } : otherOffers,
  });
}

function watch(): void {
  if (watching) return;
  watching = true;
  useApp.subscribe((state, prev) => {
    if (state.datasets === prev.datasets) return;
    for (let i = log.length - 1; i >= 0; i--) {
      const rec = log[i];
      if (rec.phase.applied && state.datasets === rec.beforeDatasets) {
        rec.after = readRanges(rec.datasetId); // what the tools hold now, for a redo
        rec.phase = { applied: false, redoDatasets: prev.datasets };
        writeRanges(rec.datasetId, rec.before);
        return;
      }
      if (!rec.phase.applied && state.datasets === rec.phase.redoDatasets) {
        rec.phase = { applied: true };
        writeRanges(rec.datasetId, rec.after);
        return;
      }
    }
  });
}

/** Call BEFORE the shift, right after the caller recorded its undo step: returns the function that finishes the record. */
export function trackRangesForUndo(datasetId: string): () => void {
  const before = readRanges(datasetId);
  const beforeDatasets = useApp.getState().history.at(-1)?.snapshot.datasets; // the sheets the undo step restores
  return () => {
    if (!beforeDatasets) return; // inside a history batch: the batch's own entry owns the restore
    watch();
    log.push({ datasetId, beforeDatasets, before, after: readRanges(datasetId), phase: { applied: true } });
    if (log.length > CAP) log.shift();
  };
}

/** Test seam: forget every record. */
export function resetRangeUndoForTests(): void {
  log.length = 0;
}
