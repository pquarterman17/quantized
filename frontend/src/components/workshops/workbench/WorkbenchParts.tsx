// Shared workbench shell (lane WB): the display parts every previewing tool
// composes with its own input summary (AnalysisInputSummary or the tool's
// summary) and its own parameter fields. State lives in useWorkbenchPreview /
// useWorkbenchCommit / useAnalysisCommit; these are presentation only.
//
// - WorkbenchPreviewFrame: marks a preview as PROVISIONAL ("Preview (not
//   saved)"), says when it is loading, and when it is out of date.
// - OutOfDateNote: the one "Out of date" wording, also used on its own by a
//   tool whose result is not a provisional preview (a recorded fit).
// - WorkbenchMessage: one place for "why it cannot run" (a refusal, from the
//   tool's validation) and "the run failed" (an error, from the backend).
// - WorkbenchActions: the tool footer (overlays/ToolFooter) with the commit as
//   its primary: disabled WITH its reason, Cancel only while it runs.
// - WorkbenchProgress: determinate progress (done / total, or a fraction the
//   backend reports) with an optional Stop; indeterminate only when the
//   backend reports no fraction.

import type { ReactNode } from "react";

import { formatBytes } from "../../../lib/formatBytes";
import ToolFooter from "../../overlays/ToolFooter";
import { Button } from "../../primitives";

export const PROVISIONAL_LABEL = "Preview (not saved)";

/** The shared "Out of date" marker: a result whose inputs or settings changed
 *  after it was computed. `children` says what changed (a lower-case clause).
 *  A tool whose result is not a provisional preview (a fit already recorded)
 *  uses this on its own; it must also withhold what would commit the result. */
export function OutOfDateNote({ children, block = false }: { children: ReactNode; block?: boolean }) {
  return block
    ? <div className="qzk-helptext qz-wb-preview-stale" role="status" data-stale="true">Out of date: {children}</div>
    : <span className="qz-wb-preview-stale" data-stale="true">Out of date: {children}</span>;
}

export function WorkbenchPreviewFrame({ loading = false, stale = false, children }: {
  loading?: boolean;
  /** The shown preview was computed for inputs that have since changed. */
  stale?: boolean;
  children?: ReactNode;
}) {
  return (
    <section className="qz-wb-preview" data-provisional="true" data-stale={stale ? "true" : undefined} aria-label={PROVISIONAL_LABEL}>
      <div className="qz-wb-preview-badge">
        <span className="qz-wb-preview-tag">{PROVISIONAL_LABEL}</span>
        {loading && <span aria-live="polite">Previewing…</span>}
        {stale && !loading && <OutOfDateNote>the inputs changed since this preview.</OutOfDateNote>}
      </div>
      {children}
    </section>
  );
}

/** A refusal (the tool will not run on these inputs) wins over an error
 *  (the run failed); nothing renders when there is neither. */
export function WorkbenchMessage({ refusal, error }: { refusal?: string | null; error?: string | null }) {
  const text = refusal || error;
  if (!text) return null;
  return (
    <p className="qz-error qz-wb-message" role="alert" data-kind={refusal ? "refusal" : "error"}>
      {text}
    </p>
  );
}

export function WorkbenchActions({
  onCancel, commitLabel, busyLabel, busy, disabledReason, shownReason, onCommit, children,
}: {
  /** Aborts a pending commit (a non-modal tool has no idle Cancel; it closes from its title bar). */
  onCancel?: () => void;
  commitLabel: string;
  busyLabel: string;
  busy: boolean;
  /** Why the commit is unavailable; null/"" when it is enabled. */
  disabledReason: string | null | undefined;
  /** The refusal / error the tool already shows above (not repeated in the footer). */
  shownReason?: string | null;
  onCommit: () => void;
  children?: ReactNode;
}) {
  return (
    <ToolFooter primary={{ label: commitLabel, busyLabel, busy, disabledReason, shownReason, run: onCommit, cancel: onCancel }}>
      {children}
    </ToolFooter>
  );
}

export type WorkbenchProgressValue =
  | {
    done: number;
    total: number;
    current?: string | null;
    /** Names the step a multi-phase run is in ("Checking", "Creating"). */
    phase?: string | null;
    /** A byte-weighted run (Pack project): the bar and text follow bytes while
     *  `done` / `total` stay the item counts (named by `unit`). */
    bytes?: { done: number; total: number };
    unit?: string;
  }
  | { fraction: number | null; message?: string | null };

export function WorkbenchProgress({ progress, label, onStop, stopLabel = "Stop after current", stopDisabled = false }: {
  progress: WorkbenchProgressValue | null;
  /** Accessible name of the progress bar. */
  label: string;
  onStop?: () => void;
  stopLabel?: string;
  stopDisabled?: boolean;
}) {
  if (!progress) return null;
  const counted = "done" in progress;
  // A job that reports NaN / out of range is shown as indeterminate / clamped.
  const fraction = "done" in progress ? null : Number.isFinite(progress.fraction) ? Math.min(1, Math.max(0, progress.fraction as number)) : null;
  const bytes = "done" in progress ? progress.bytes : undefined;
  const text = counted
    ? bytes
      ? `${progress.done} of ${progress.total} ${progress.unit ?? "items"} · ${formatBytes(bytes.done)} of ${formatBytes(bytes.total)}`
      : `${progress.phase ? `${progress.phase} ` : ""}${progress.done}/${progress.total}${progress.current ? ` — ${progress.current}` : ""}`
    : `${fraction == null ? "" : `${Math.round(fraction * 100)}%`}${progress.message ? ` ${progress.message}` : ""}`.trim();
  const bar = counted
    ? <progress aria-label={label} value={bytes ? bytes.done : progress.done} max={Math.max(bytes ? bytes.total : progress.total, 1)} style={{ width: "100%" }} />
    : fraction == null
      ? <progress aria-label={label} style={{ width: "100%" }} />
      : <progress aria-label={label} value={fraction} max={1} style={{ width: "100%" }} />;
  return (
    <div className="qzk-ds-meta qz-wb-progress" aria-live="polite" style={{ marginTop: 8 }}>
      {text}
      {bar}
      {onStop && <Button size="sm" onClick={onStop} disabled={stopDisabled} style={{ marginTop: 4 }}>{stopLabel}</Button>}
    </div>
  );
}
