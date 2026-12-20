// Peaks workshop — the fitted-peak table's header strip: model, the fit's
// metrics and, for a simultaneous fit, its quality verdict in the tone
// lib/peakFitStatus gives it (UX audit 9 #3: a fit stuck at R² 0.94 read as a
// plain line of numbers). Split from PeaksPanel to keep it under the .tsx
// ceiling.

import { StatusDot } from "../../primitives";
import { fmtNum } from "../../../lib/format";
import { peakRangeTexts } from "../../../lib/fitPeakNotes";
import { peakFitStatus } from "../../../lib/peakFitStatus";
import type { PeakReview } from "../../../lib/peakFitReview";
import type { MultiFitResult, PeakTable } from "../../../lib/peakTable";

const faint = { color: "var(--text-faint)" } as const;

interface Props {
  /** The durable table's provenance when paired with the shown rows, else the local fit. */
  metrics: PeakTable["provenance"] | MultiFitResult | null;
  /** Whether the durable table is paired with the shown rows. */
  paired: boolean;
  peakTable: PeakTable | null;
  modelFit: boolean;
  edited: number;
  excluded: number;
  /** The shown fit's quality flags: a fit with flagged peaks is not a plain success. */
  review?: PeakReview | null;
}

/** "weighted by 1/√counts" for a fit weighted that way; the relative form says the counts were unknown. */
function weightingText(m: Props["metrics"]): string {
  const w = m && "weighting" in m ? m.weighting : undefined;
  if (!w) return "";
  const relative = typeof w === "string" ? w === "counts-relative" : !w.scaleKnown;
  if (typeof w !== "string" && w.kind === "none") return "";
  return relative ? " · weighted by 1/√Y (counts unknown, relative)" : " · weighted by 1/√counts";
}

export default function PeakFitSummary({ metrics, paired, peakTable, modelFit, edited, excluded, review }: Props) {
  const independent = paired && peakTable?.provenance.method === "independent";
  // Judged only for a simultaneous fit that recorded its quality: a model fit
  // reports its own warnings, and an independent fit has no global R².
  const judged = !!metrics?.solver && !modelFit && !independent;
  const status = judged && metrics ? peakFitStatus(metrics) : null;
  // Which peaks the fit could not hold: named here, so a converged fit with failed peaks never reads as a plain success.
  const failed = review ? review.rows.flatMap((f, i) => (f.length > 0 ? [i + 1] : [])) : [];
  return (
    <div className="qzk-ds-meta" style={{ ...faint, marginBottom: 4 }}>
      {metrics?.model} ·{" "}
      {metrics?.R2 != null
        ? `R² = ${fmtNum(metrics.R2)}`
        : !paired
          ? "" // table not yet paired with this fit (one frame on a switch)
          : independent
            ? "independent fits"
            : modelFit && peakTable?.provenance.ssr != null
              ? "R² undefined" // an unedited model fit (SSR clears with R² on any edit)
              : "fit metrics cleared by manual changes"}
      {modelFit && " · Peak analyzer model fit"}
      {edited > 0 && ` · ${edited} edited by hand`}
      {metrics?.rmse != null && ` · RMSE = ${fmtNum(metrics.rmse)}`}
      {excluded > 0 && ` · ${excluded} excluded`}
      {metrics && "bgDegree" in metrics && typeof metrics.bgDegree === "number" && metrics.solver
        ? ` · background degree ${metrics.bgDegree}${"bgAuto" in metrics && metrics.bgAuto ? " (chosen from the data)" : ""}`
        : ""}
      {weightingText(metrics)}
      {status && (
        <div data-fit-status={status.tone} style={{ marginTop: 2 }}>
          <StatusDot
            tone={status.tone}
            label={status.tone === "warn"
              ? status.text.split(" · ")[0]
              : failed.length > 0
                ? `Converged, but ${failed.length === 1 ? "peak" : "peaks"} ${failed.slice(0, 6).join(", ")}${failed.length > 6 ? ` and ${failed.length - 6} more` : ""} need${failed.length === 1 ? "s" : ""} review`
                : "Converged · ± 1σ from the fit covariance"}
          />
        </div>
      )}
      {peakRangeTexts(metrics).map((t) => (
        <div key={t} role="note" aria-label="Peak outside the fitted range" style={{ marginTop: 2 }}>{t}</div>
      ))}
    </div>
  );
}
