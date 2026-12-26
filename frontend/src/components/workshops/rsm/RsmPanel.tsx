// RSM analysis workshop — view. A draggable ToolWindow for a 2D reciprocal-
// space-map dataset: find the brightest peaks (substrate/film), then compute
// strain + relaxation from their Q-space centres. Thin — logic lives in useRsm.
//
// RSM_CUTS_PLAN item 7's peak-anchored radial/transverse cut actions live
// here, not on the map toolbar: this panel already lists every fitted peak,
// so a per-peak action is reachable without hunting (the plan's own
// wording). Two layers: a top "Peak cuts" row (film-peak default, disabled
// with a visible reason when there is nothing to cut yet — never silently
// inert) for the 1-click common case, plus a compact ∥/⟂ pair on EVERY peak
// row once the table renders, so any peak is one click away as the anchor.

import ToolFooter from "../../overlays/ToolFooter";
import ToolWindow from "../../overlays/ToolWindow";
import { NumberField } from "../../primitives/NumberField";
import { Button } from "../../primitives";
import { peakHasQCentre } from "../../../lib/rsmPeakCut";
import type { RsmPeak } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { OutOfDateNote } from "../workbench/WorkbenchParts";
import { useRevealAfterRun } from "../resultbook/useRevealAfterRun";
import { strainPair, useRsm } from "./useRsm";
import Icon from "../../primitives/Icon";
import { ARROW_RIGHT } from "../../../lib/glyphPathsPanels";

function fmt(v: number | null | undefined, digits = 4): string {
  if (v == null || !Number.isFinite(v)) return "—";
  const a = Math.abs(v);
  if (a !== 0 && (a < 1e-3 || a >= 1e5)) return v.toExponential(2);
  return Number(v.toPrecision(digits)).toString();
}

const pct = (v: number | null | undefined): string =>
  v == null || !Number.isFinite(v) ? "—" : `${(v * 100).toFixed(3)} %`;

/** eps_parallel specifically: a null value here always means the backend
 *  refused it as degenerate (see RsmStrainResponse.warnings), never "not
 *  computed yet" — say so instead of a bare dash that reads as pending. The
 *  detailed reason goes on the value's `title` (RsmStrainResponse.warnings[0]),
 *  same disabled-with-reason-on-hover idiom item 7 already established for
 *  the peak-cut buttons in this panel — one idiom, not two. */
const epsParallel = (v: number | null | undefined): string =>
  v == null || !Number.isFinite(v) ? "not measurable" : `${(v * 100).toFixed(3)} %`;

const SPACING_NOTE =
  "These are 2π divided by the Q component, not lattice parameters. A lattice parameter also needs the " +
  "reflection's h k l (for a cubic cell, a = 2π·√(h²+k²+l²)/|Q|). Only the ratios, the strains above, are meaningful.";

export default function RsmPanel() {
  const setOpen = useApp((s) => s.setRsmOpen);
  const {
    active,
    isRsm,
    nPeaks,
    peaks,
    strain,
    stale,
    busy,
    error,
    setNPeaks,
    analyze,
    computeStrain,
    clear,
    radialCut,
    transverseCut,
    cutBusy,
    defaultCutPeak,
    cutDisabledReason,
  } = useRsm();

  const reveal = useRevealAfterRun(peaks, busy);
  const revealStrain = useRevealAfterRun(strain, busy);
  const close = () => {
    clear();
    setOpen(false);
  };
  const canStrain = !!peaks && !stale && strainPair(peaks) != null;

  return (
    <ToolWindow id="rsm" title="RSM analysis" width={360} onClose={close}>
      {!active && <Hint>Select a dataset first.</Hint>}

      {active && (
        <>
          {!isRsm && (
            <Hint>
              The active dataset is not a 2-D reciprocal-space map. Import a 2-D XRDML
              area scan (it carries Qx/Qz columns).
            </Hint>
          )}

          <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: isRsm ? 0 : 10 }}>
            <label className="qzk-field-lbl" style={{ margin: 0 }}>
              Peak cuts
            </label>
            <Button
              size="sm"
              disabled={!!cutDisabledReason || cutBusy}
              title={cutDisabledReason ?? `Radial cut through the ${defaultCutPeak?.classification} peak (along Q — d-spacing/strain)`}
              onClick={() => defaultCutPeak && void radialCut(defaultCutPeak)}
            >
              ∥ Radial
            </Button>
            <Button
              size="sm"
              disabled={!!cutDisabledReason || cutBusy}
              title={cutDisabledReason ?? `Transverse cut through the ${defaultCutPeak?.classification} peak (across Q — mosaic/tilt)`}
              onClick={() => defaultCutPeak && void transverseCut(defaultCutPeak)}
            >
              ⟂ Transverse
            </Button>
          </div>

          {isRsm && (
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 10 }}>
              <label className="qzk-field-lbl" style={{ margin: 0 }}>
                Peaks
              </label>
              <NumberField aria-label="Peaks" value={nPeaks} width={64} onChange={(v) => setNPeaks(Math.max(1, Number(v) || 1))} />
            </div>
          )}

          {stale && (
            <OutOfDateNote block>the peak count changed after these peaks were found. Find peaks again.</OutOfDateNote>
          )}

          {peaks && peaks.length > 0 && (
            <div ref={reveal.ref}>
            <table className="qzk-rsm-table" style={{ width: "100%", marginTop: 12, fontSize: 11, borderCollapse: "separate", borderSpacing: "4px 2px" }}>
              <thead style={{ color: "var(--text-faint)", textAlign: "right" }}>
                <tr>
                  <th style={{ textAlign: "left" }}>type</th>
                  <th>ω</th>
                  <th>2θ</th>
                  <th>Qx</th>
                  <th>Qz</th>
                  <th style={{ textAlign: "left" }}>cut</th>
                </tr>
              </thead>
              <tbody style={{ fontVariantNumeric: "tabular-nums" }}>
                {peaks.map((p) => (
                  <PeakRow key={p.rank} peak={p} busy={cutBusy || stale} onRadial={radialCut} onTransverse={transverseCut} />
                ))}
              </tbody>
            </table>
            </div>
          )}

          {peaks && peaks.length > 0 && (
            <div style={{ marginTop: 12 }}>
              <Button
                size="sm"
                disabled={busy || !canStrain}
                title={canStrain || stale ? undefined : "Strain needs a substrate peak and a film peak in the list above"}
                onClick={() => { revealStrain.arm(); void computeStrain(); }}
              >
                <span>Compute strain <Icon d={ARROW_RIGHT} /></span>
              </Button>
            </div>
          )}

          {strain && !stale && (
            <div
              ref={revealStrain.ref}
              className="qzk-ds-meta"
              style={{ marginTop: 12, display: "grid", gridTemplateColumns: "auto auto", gap: "4px 16px" }}
            >
              <span>ε∥ (in-plane)</span>
              <strong title={strain.warnings[0]}>{epsParallel(strain.eps_parallel)}</strong>
              <span>ε⊥ (out-of-plane)</span>
              <strong>{pct(strain.eps_perp)}</strong>
              <span>Relaxation R</span>
              <strong>{strain.relaxation == null ? "—" : fmt(strain.relaxation, 3)}</strong>
              <span title={SPACING_NOTE}>2π/|Qx| film / sub (Å)</span>
              <strong title={SPACING_NOTE}>
                {strain.eps_parallel != null && Number.isFinite(strain.eps_parallel)
                  ? `${fmt(strain.a_film_parallel)} / ${fmt(strain.a_sub_parallel)}`
                  : "—"}
              </strong>
              <span title={SPACING_NOTE}>2π/|Qz| film / sub (Å)</span>
              <strong title={SPACING_NOTE}>
                {fmt(strain.a_film_perp)} / {fmt(strain.a_sub_perp)}
              </strong>
              {strain.eps_parallel != null && strain.warnings.length > 0 && (
                <span style={{ gridColumn: "1 / -1", color: "var(--warn)" }}>{strain.warnings.join(" ")}</span>
              )}
            </div>
          )}
        </>
      )}

      {error && (
        <div className="qzk-ds-meta" style={{ marginTop: 10, color: "var(--danger)" }}>
          {error}
        </div>
      )}
      {isRsm && <ToolFooter primary={{ label: "Find peaks", busy, busyLabel: "Working…", run: () => { reveal.arm(); void analyze(); } }} />}
    </ToolWindow>
  );
}

function Hint({ children }: { children: React.ReactNode }) {
  return (
    <div className="qzk-ds-meta" style={{ color: "var(--text-faint)" }}>
      {children}
    </div>
  );
}

/** One peak's table row + its own ∥ (radial) / ⟂ (transverse) cut actions —
 *  "any peak clickable as the anchor" (Resolved decisions), disabled with a
 *  reason when that SPECIFIC peak has no finite Q centre (a mixed pole-
 *  figure/RSM batch can have some peaks resolved in Q and some not). */
function PeakRow({
  peak,
  busy,
  onRadial,
  onTransverse,
}: {
  peak: RsmPeak;
  busy: boolean;
  onRadial: (p: RsmPeak) => Promise<void>;
  onTransverse: (p: RsmPeak) => Promise<void>;
}) {
  const hasQ = peakHasQCentre(peak);
  const reason = hasQ ? null : "No reciprocal-space center";
  return (
    <tr style={{ textAlign: "right" }}>
      <td style={{ textAlign: "left", color: "var(--text)" }}>{peak.classification}</td>
      <td>{fmt(peak.centre_angle[0], 5)}</td>
      <td>{fmt(peak.centre_angle[1], 5)}</td>
      <td>{fmt(peak.centre_Q[0])}</td>
      <td>{fmt(peak.centre_Q[1])}</td>
      <td style={{ textAlign: "left", whiteSpace: "nowrap" }}>
        <button
          aria-label="Radial cut"
          className="qzk-chip-reset"
          disabled={!hasQ || busy}
          title={reason ?? `Radial cut through this ${peak.classification} peak`}
          onClick={() => void onRadial(peak)}
        >
          ∥
        </button>
        <button
          aria-label="Transverse cut"
          className="qzk-chip-reset"
          disabled={!hasQ || busy}
          title={reason ?? `Transverse cut through this ${peak.classification} peak`}
          onClick={() => void onTransverse(peak)}
        >
          ⟂
        </button>
      </td>
    </tr>
  );
}
