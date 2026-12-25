// Curve Fit's footer: the fit's status, Auto-guess, and the primary (Fit, then
// Refit). With several worksheets in scope the primary opens the batch and
// "Fit active only" is the secondary.

import ToolFooter from "../../overlays/ToolFooter";
import { Button } from "../../primitives";
import { useAnalysisSelection, toolSelectionOf } from "../../../store/analysisSelection";
import type { FitStatusTone } from "./curveFitStatus";

const TONE_COLOR: Record<FitStatusTone, string> = {
  ok: "var(--text-dim)",
  warn: "var(--warn)",
  danger: "var(--danger)",
  dim: "var(--text-faint)",
};

export interface CurveFitFooterProps {
  /** No dataset is selected. */
  hasData: boolean;
  busy: boolean;
  /** A fit (not an auto-guess) is running: the button says so. */
  fitting: boolean;
  /** A fit of this setup is already on screen. */
  refit: boolean;
  onGuess: () => void;
  onFit: () => void;
  status: { text: string; tone: FitStatusTone; detail?: string };
  /** "Fit N worksheets": expand the batch section in Advanced. */
  onOpenBatch: () => void;
}

export default function CurveFitFooter({ hasData, busy, fitting, refit, onGuess, onFit, status, onOpenBatch }: CurveFitFooterProps) {
  // Several worksheets in scope: Fit means the batch, not a silent fit of the active one.
  const scope = useAnalysisSelection((s) => toolSelectionOf(s, "curvefit")?.items.length ?? 0);
  const batch = scope >= 2;
  return (
    <ToolFooter
      status={
        <span className="qz-cf-status" role="status" title={status.detail ?? status.text} style={{ color: TONE_COLOR[status.tone] }}>
          {status.text}
        </span>
      }
      primary={{
        label: batch ? `Fit ${scope} worksheets` : refit ? "Refit" : "Fit",
        run: batch ? onOpenBatch : onFit,
        disabledReason: hasData ? null : "Select a dataset first.",
        busy,
        busyLabel: fitting ? "Fitting…" : "Guessing…",
        title: batch
          ? `Open the batch: fit ${scope} worksheets with this model (Run is one click away)`
          : "Fit the model to the selected data (the result opens in the Results tab)",
      }}
    >
      {batch && (
        <Button size="sm" variant="ghost" disabled={!hasData || busy} title="Fit only the active worksheet, not the batch (the result opens in the Results tab)" onClick={onFit}>
          Fit active only
        </Button>
      )}
      <Button size="sm" variant="ghost" disabled={!hasData || busy} title="Fill the start values from the data without fitting" onClick={onGuess}>
        Auto-guess
      </Button>
    </ToolFooter>
  );
}
