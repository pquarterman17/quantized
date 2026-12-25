// Peaks workshop — view. A draggable ToolWindow listing detected peaks
// (center / height / FWHM / SNR) with markers on the plot via the store overlay
// (see usePeaks), plus fit controls: fit all peaks simultaneously (shared
// background) or each independently, then show the fitted parameters + R².
// "→ Report" lands the fitted peak table as a #36 report sheet in the library.
//
// Fitted tables are durable on the dataset; Peak analyzer model-fit tables and
// polished simultaneous fits additionally show their standard errors through
// PeakValueCell, and PeakFitSummary states the fit's quality.

import { useState } from "react";
import { useShallow } from "zustand/react/shallow";
import { useBatchWindowOpen } from "./useBatchWindowOpen";
import PeakWindowButtons, { AlignPeaksWindow } from "./AlignPeaksLauncher";
import PeakFitControls from "./PeakFitControls";
import PeakXrdNotes from "./PeakXrdNotes";
import DetectedPeakActions from "./DetectedPeakActions";
import LabelPeaksSection from "./LabelPeaksSection";
import PeakTable from "./PeakTable";
import PeakValueCell from "./PeakValueCell";
import PeakFitSummary from "./PeakFitSummary";
import PeakReviewNote, { REVIEW_HEADER, ReviewCell } from "./PeakReviewNote";
import PeakTableExport from "./PeakTableExport";
import { peakFitVerdict } from "../../../lib/peakFitStatus";
import { dCells, dHeader, peakDContext } from "./peakWindowExport";
import { noPeaksText } from "./peakSource";
import { usePeakReport } from "./usePeakReport";
import { usePeakSettings } from "./usePeakSettings";
import { usePeakTableSelection } from "./peakSelection";
import { usePeaks } from "./usePeaks";
import ToolFooter from "../../overlays/ToolFooter";
import ToolWindow from "../../overlays/ToolWindow";
import { askParams } from "../../overlays/ParamDialog";
import { Button } from "../../primitives";
import { OutOfDateNote, WorkbenchMessage } from "../workbench/WorkbenchParts";
import { lazyRegion } from "../../../lib/lazyRegion";
import { fmtNum } from "../../../lib/format";
import { manualEditCount, peakManualEditProblem } from "../../../lib/peakTableFit";
import type { FittedPeak } from "../../../lib/types";
import { toast } from "../../../store/toasts";
import { useApp } from "../../../store/useApp";
import { clearSelectionForTool } from "../../../store/analysisSelection";
import PeakAnalysisInputs from "./PeakAnalysisInputs";
import { connectionHint } from "../../../lib/importFailureHint";
// Stable fallback: a fresh [] would needlessly reset selection each render.
const NO_FITTED_PEAKS: FittedPeak[] = [];
// Opened on demand only: its chunk loads on the first "Batch integrate…".
const BatchIntegrateWindow = lazyRegion(() => import("./BatchIntegrateWindow"), "Batch integrate");
// Lazy for the same reason the Peak analyzer's step ② loads it lazily
// (peakwizard/StepFindAdvanced.tsx): the disclosure is rarely opened, and a
// STATIC import here would make the module — shared with that lazy step — a
// preload of this panel, i.e. one more chunk name in the entry's manifest
// (measured +42 eager bytes, 2026-09-30).
const PeakFindAdvanced = lazyRegion(() => import("./PeakFindAdvanced"), "Advanced");
// Named settings (peak recipes): the shared preset bar, lazy.
const PeaksPresetBar = lazyRegion(() => import("./PeaksPresetBar"), "Presets");
export default function PeaksPanel() {
  const setOpen = useApp((s) => s.setPeaksOpen);
  const setPeakOverlay = useApp((s) => s.setPeakOverlay);
  const plotView = useApp(useShallow((s) => ({ xKey: s.xKey, yKeys: s.yKeys, seriesOrder: s.seriesOrder })));
  const [labeling, setLabeling] = useState(false);
  const [batchOpen, setBatchOpen] = useBatchWindowOpen();
  const [alignOpen, setAlignOpen] = useBatchWindowOpen("peak-align"); // also "Open in Align to peak"
  const { find, commitFind, commitPoint, draft, setDraft, fitOpts, setFitOpts } = usePeakSettings();
  const {
    active,
    peaks,
    rejected,
    emptyNote,
    xrdInfo,
    direction,
    busy,
    error,
    fitResult,
    review,
    peakTable,
    toggleExcluded,
    editFittedPeak,
    removeFittedPeaks,
    addDetectedPeakAt,
    removeDetectedPeaks,
    fitting,
    fitError,
    fitOutOfDate,
    fitTogether,
    fitEach,
    labelPeaks,
  } = usePeaks(find);

  const close = () => {
    setPeakOverlay(null); // remove the markers when the panel closes
    clearSelectionForTool("peaks");
    setOpen(false);
  };

  const { reporting, toReport } = usePeakReport(fitResult, active, fitOutOfDate, peakTable, plotView);

  const hasFit = fitResult != null && fitResult.peaks.length > 0;
  const labelSource = hasFit ? fitResult.peaks : peaks;
  const labelKind = hasFit ? "fitted" : "detected";

  // Peak-selection follow-up (RULINGS 1-3): one selection per table, each
  // scoped to the array that currently backs it — see peakSelection.ts's
  // header for why RULING 2's reset is keyed on THIS array's reference, and
  // NO_FITTED_PEAKS's comment for why the fallback must be a stable const.
  //
  // `governs` (K1 review finding): the two tables are mutually exclusive as
  // a labeling SOURCE — only one ever backs "Label peaks" (`hasFit` picks
  // it, same as `labelKind`/`labelSource` below) — so the LOSING table's
  // hook-level selection must clear the instant it stops governing, not
  // merely be masked at render time; see peakSelection.ts's own doc for why
  // a mask-only fix would let a stale pick resurrect if governance flips
  // back (e.g. a fit that lands zero peaks).
  const detectedSelection = usePeakTableSelection(peaks, !hasFit);
  const fittedSelection = usePeakTableSelection(fitResult?.peaks ?? NO_FITTED_PEAKS, hasFit);
  // The selection that governs "Label peaks" is whichever table matches the
  // CURRENT labelKind — the same fitted-over-detected choice `labelSource`
  // already makes, so the button always acts on the table it's naming.
  const activeSelection = hasFit ? fittedSelection.selected : detectedSelection.selected;
  const selectedCount = activeSelection.size;

  const runLabelPeaks = async () => {
    setLabeling(true);
    try {
      // RULING 3: an existing selection narrows to just those peaks; an
      // empty selection (the default) keeps labeling every peak in
      // `labelSource` — `labelPeaks` itself treats a zero-size Set the same
      // as `undefined`, so passing it unconditionally is safe either way.
      await labelPeaks(activeSelection);
    } finally {
      setLabeling(false);
    }
  };

  const dCtx = peakDContext(active, plotView.xKey, xrdInfo?.source); // d (Å) column: 2θ axes of a scan with a d at x
  const dCol = dCtx ? [dHeader(dCtx)] : [];
  const dCell = (c: number) => dCells(dCtx, c);
  const rows = peaks.map((p, i) => [
    i + 1,
    fmtNum(p.center),
    ...dCell(p.center),
    fmtNum(p.height),
    fmtNum(p.fwhm),
    fmtNum(p.localSNR),
  ]);

  // The durable table (audit P2.1) is index-aligned with `fitResult.peaks` —
  // one is built from the other (lib/peakTable) — so row i's `excluded` flag
  // and durable id come from `peakTable.peaks[i]`.
  //
  // PAIRED, NOT ASSUMED (review round 2). `peakTable` is a REACTIVE store read
  // while `fitResult` is local state written inside usePeaks' effect, so on a
  // dataset switch the paint that happens BEFORE that effect has dataset B's
  // table beside dataset A's fitted rows. Positional `peakTable?.peaks[i]`
  // then handed row i of A's numbers B's durable id and `excluded` flag — one
  // frame, but a click in it would have excluded a peak in the wrong table.
  // Require the table to be THIS dataset's and to have the same row count
  // before pairing at all; otherwise no checkbox renders for that one frame,
  // which is the honest answer rather than a wrong one.
  //
  // ONE SOURCE FOR THE NUMBERS (2026-09-26). Once paired, every value cell and
  // the header metrics read the DURABLE table, never `fitResult` — the local
  // copy usePeakManualEdits re-derives from the table only after an async
  // resolve. Reading the copy let a hand edit of FWHM or height, or a table
  // published from the Peak analyzer, show the OLD value beside the NEW row's
  // error for that interval. `fitResult` still drives what the table cannot:
  // the unpublished-fit case, and the row selection (whose reset is keyed on
  // that array's identity).
  const entries =
    peakTable &&
    peakTable.provenance.datasetId === active?.id &&
    peakTable.peaks.length === (fitResult?.peaks.length ?? -1)
      ? peakTable.peaks
      : null;
  const shown = entries ?? fitResult?.peaks ?? [];
  const metrics = entries && peakTable ? peakTable.provenance : fitResult;
  // Errors are shown only for a table that measured them: a model fit's, or a
  // polished "Fit peaks" (lib/peakTable.ts's UNCERTAINTIES note).
  const modelFit = entries !== null && peakTable?.provenance.producer === "model_fit";
  const measured = modelFit || (entries !== null && !!peakTable?.provenance.solver);
  // Quality flags apply only to the rows they were computed for (same length).
  const flags = review && review.rows.length === shown.length ? review.rows : null;
  // The same fit-quality rule as the summary strip, for the exported table: judged only for a simultaneous fit.
  const exportVerdict = metrics?.solver && !modelFit && peakTable?.provenance.method !== "independent" ? peakFitVerdict(metrics) : "";
  const flagged = new Set(flags ? flags.flatMap((f, i) => (f.length > 0 ? [i] : [])) : []);
  const fitRows = shown.map((p, i) => {
    const entry = entries?.[i];
    const errOf = measured ? entry : undefined;
    return [
      i + 1,
      ...(flags ? [<ReviewCell key="r" flags={flags[i]} />] : []),
      <PeakValueCell key="c" value={p.center} field="center" entry={errOf} />,
      ...dCell(p.center),
      <PeakValueCell key="h" value={p.height} field="height" entry={errOf} />,
      <PeakValueCell key="w" value={p.fwhm} field="fwhm" entry={errOf} />,
      <PeakValueCell key="a" value={p.area} field="area" entry={errOf} windowed={p.areaWindowed} />,
      entry ? (
        <input
          type="checkbox"
          // Checked = INCLUDED, so the common case is a row of ticks and an
          // exclusion reads as a gap. The label names the peak, because a bare
          // "include" repeated N times is useless to a screen reader.
          aria-label={`include peak ${i + 1}`}
          checked={!entry.excluded}
          // The row itself is a selection target (PeakTable's onSelect); without
          // this, ticking a box would also move the peak selection. KEYBOARD
          // TOO (review round 2): the row's own onKeyDown calls
          // `preventDefault()` on " "/"Enter" and selects, so Space on a
          // focused checkbox cancelled the browser's own toggle AND moved the
          // selection — the box was a Tab stop that did nothing except the one
          // thing the mouse path is careful to prevent. Stopping the key here
          // leaves the native activation (which fires onChange) untouched.
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key === " " || e.key === "Enter") e.stopPropagation();
          }}
          onChange={(e) => toggleExcluded(entry.id, !e.target.checked)}
        />
      ) : null,
    ];
  });
  const excludedCount = entries?.filter((p) => p.excluded).length ?? 0;

  const editSelectedPeak = async () => {
    if (!entries || fittedSelection.selected.size !== 1) return;
    const index = [...fittedSelection.selected][0];
    const entry = entries[index];
    if (!entry) return;
    const values = await askParams(`Edit fitted peak ${index + 1}`, [
      { key: "center", label: "Center", type: "number", default: entry.center },
      { key: "fwhm", label: "FWHM", type: "number", default: entry.fwhm },
      { key: "height", label: "Height", type: "number", default: entry.height },
      { key: "area", label: "Area", type: "number", default: entry.area },
    ], { confirmLabel: "Apply" });
    if (!values) return;
    const patch = {
      center: Number(values.center),
      fwhm: Number(values.fwhm),
      height: Number(values.height),
      area: Number(values.area),
    };
    const problem = peakManualEditProblem(patch, entry);
    if (problem) {
      toast(problem, "danger");
      return;
    }
    await editFittedPeak(entry.id, patch);
  };

  const removeSelectedPeaks = async () => {
    if (!entries || fittedSelection.selected.size === 0) return;
    const ids = new Set(
      [...fittedSelection.selected]
        .map((index) => entries[index]?.id)
        .filter((id): id is string => typeof id === "string"),
    );
    await removeFittedPeaks(ids);
  };

  const faint = { color: "var(--text-faint)" } as const;

  return (
    <>
    <ToolWindow id="peaks" title="Peaks" width={360} dockable busy={busy || fitting} onClose={close}>
      <PeakAnalysisInputs params={find.params} onPoint={commitPoint} used={direction} />
      {active && (
        <PeaksPresetBar
          settings={{ committed: find.params, draft, setDraft, fitOpts, setFitOpts }}
          fitting={fitting}
          fitError={fitError}
          fittedPeaks={fitResult?.peaks.length ?? 0}
        />
      )}
      {!active && (
        <div className="qzk-helptext" style={faint}>
          Select a dataset to find peaks.
        </div>
      )}
      {active && busy && peaks.length > 0 && <div className="qzk-ds-meta">Finding peaks…</div>}
      {active && error && <div className="qzk-ds-meta qzk-msg" style={{ color: "var(--danger)" }}>{error}{connectionHint(error)}</div>}
      {active && !busy && !error && peaks.length === 0 && <div className="qzk-ds-meta" style={faint}>{emptyNote ?? noPeaksText(rejected.length)}</div>}
      {rows.length > 0 && (
        <PeakTable
          ariaLabel="detected peaks"
          columns={["#", "center", ...dCol, "height", "FWHM", "SNR"]}
          rows={rows}
          selected={detectedSelection.selected}
          // K1: this table renders WHENEVER peaks exist, independent of
          // `hasFit` — but it only GOVERNS while `!hasFit` (see the
          // `usePeakTableSelection` calls above). Omitting `onSelect`
          // while a fit exists makes PeakTable itself render it inert
          // (no aria-selected, no highlight, no tab stop, no handler) —
          // exactly the "never look selected while ignored" contract.
          onSelect={hasFit ? undefined : detectedSelection.select}
          // A fit snapshots the current seeds. Keep the visible candidates aligned:
          // PeakTable consumes Delete but cannot mutate them until the fit lands.
          onDelete={hasFit || fitting ? undefined : () => removeDetectedPeaks(detectedSelection.selected)}
        />
      )}

      {active && !busy && !error && (
        <DetectedPeakActions
          activeId={active.id}
          peaks={peaks}
          selected={detectedSelection.selected}
          allowed={!hasFit && !fitting}
          addPeakAt={addDetectedPeakAt}
          removePeaks={removeDetectedPeaks}
        />
      )}
      {active && !busy && !error && <PeakXrdNotes metadata={active.data.metadata} rejected={rejected} info={xrdInfo} datasetId={active.id} />}
      {active && !hasFit && peaks.length > 0 && (
        <div style={{ marginTop: 6, display: "flex", gap: 6 }}>
          <PeakTableExport peaks={peaks} kind="detected" d={dCtx} datasetName={active.name} />
        </div>
      )}

      {active && (
        <PeakFindAdvanced
          value={find.params}
          busy={busy}
          onApply={commitFind}
          draft={draft}
          onDraft={setDraft}
        />
      )}

      {active && (
        <PeakFitControls opts={fitOpts} onOpts={setFitOpts} />
      )}

      <PeakWindowButtons onBatch={() => setBatchOpen(true)} onAlign={() => setAlignOpen(true)} />

      <WorkbenchMessage error={fitError && `${fitError}${connectionHint(fitError)}`} />
      {fitResult && fitResult.peaks.length > 0 && (
        <div style={{ marginTop: 8 }}>
          {fitOutOfDate && <OutOfDateNote block>the find settings changed after this fit. Fit again to report, export or label it.</OutOfDateNote>}
          <PeakFitSummary metrics={metrics ?? null} paired={entries !== null} peakTable={peakTable ?? null}
            modelFit={modelFit} edited={manualEditCount(shown)} excluded={excludedCount} review={review} />
          {review && <PeakReviewNote review={review} />}
          <PeakTable
            ariaLabel="fitted peaks"
            columns={["#", ...(flags ? [REVIEW_HEADER] : []), "center", ...dCol, "height", "FWHM", "area", "incl."]}
            flagged={flagged}
            rows={fitRows}
            selected={fittedSelection.selected}
            onSelect={fittedSelection.select}
            onDelete={() => void removeSelectedPeaks()}
          />
          <div style={{ marginTop: 8, display: "flex", gap: 6, flexWrap: "wrap" }}>
            <Button
              size="sm"
              disabled={fittedSelection.selected.size !== 1}
              onClick={() => void editSelectedPeak()}
            >
              Edit selected…
            </Button>
            <Button
              size="sm"
              disabled={fittedSelection.selected.size === 0}
              onClick={() => void removeSelectedPeaks()}
            >
              Remove selected peaks
            </Button>
            <Button size="sm" disabled={reporting || fitOutOfDate} title={fitOutOfDate ? "Fit again: the find settings changed after this fit." : undefined} onClick={() => void toReport()}>
              {reporting ? "Adding…" : "Add to report"}
            </Button>
            {!fitOutOfDate && <PeakTableExport peaks={shown} kind="fitted" d={dCtx} flags={flags} verdict={exportVerdict} datasetName={active?.name ?? "peaks"} />}
          </div>
        </div>
      )}

      {active && !busy && labelSource.length > 0 && (
        <LabelPeaksSection peaks={labelSource} kind={labelKind} selected={selectedCount} labeling={labeling} outOfDate={fitOutOfDate} onLabel={() => void runLabelPeaks()} />
      )}
      <ToolFooter
        primary={peaks.length > 0
          ? { label: "Fit peaks", run: () => void fitTogether(fitOpts), busy: fitting, busyLabel: "Fitting…", title: "Fit every peak together, sharing one background" }
          : { label: "Find peaks", run: () => commitFind(draft), busy, busyLabel: "Finding peaks…", disabledReason: active ? null : "Select a dataset first." }}
      >
        {peaks.length > 0 && (
          <Button size="sm" disabled={fitting} title="Fit each peak on its own" onClick={() => void fitEach(fitOpts)}>
            Fit each
          </Button>
        )}
      </ToolFooter>
    </ToolWindow>
    {/* A sibling, not a child: a window nested in this one's body would be clipped by it. */}
    {batchOpen && <BatchIntegrateWindow seedPeaks={fitOutOfDate ? peaks : labelSource} point={find.params.point} onClose={() => setBatchOpen(false)} />}
    {alignOpen && <AlignPeaksWindow seedPeaks={fitOutOfDate ? peaks : labelSource} point={find.params.point} onClose={() => setAlignOpen(false)} />}
    </>
  );
}
