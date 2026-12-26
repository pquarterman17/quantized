// Williamson-Hall section — view. An editable peak table (2θ, FWHM) plus
// instrument params (wavelength, K factor, instrumental broadening); the
// add/remove-row layout mirrors the reflectivity workshop's LayerTable. Thin —
// logic lives in useWilliamsonHall.
//
// "Use fitted peaks" (audit P2.1) fills the table from the active dataset's
// durable peak table instead of making the user retype the Peaks workshop's
// results; the provenance line under it names what was loaded. It is DISABLED,
// with the reason spelled out beside it, when the hook refuses the table —
// the data moved under the fit, or the fit ran on an axis that is not 2-theta
// in degrees (useWilliamsonHall's `fittedBlockedReason`).

import { lazy, Suspense } from "react";

import { DataTable } from "../../primitives/DataTable";
import { IconButton } from "../../primitives/IconButton";
import { NumberField } from "../../primitives/NumberField";
import { Button } from "../../primitives";
import { fmtNum as fmt } from "../../../lib/format";
import { lazyRegion } from "../../../lib/lazyRegion";
import { INSTRUMENT_IN_QUADRATURE, NO_INSTRUMENT_WIDTH, williamsonHallWarnings } from "../../../lib/williamsonHallWarnings";
import { williamsonHallInWindow, williamsonHallWindowProblem } from "../../../lib/williamsonHallWindow";
import AddToReportButton from "../windowreport/AddToReportButton";
import { useWilliamsonHall } from "./useWilliamsonHall";
import { useRevealAfterRun } from "../resultbook/useRevealAfterRun";
import Icon from "../../primitives/Icon";
import { MINUS, PLUS } from "../../../lib/glyphPaths";

const WilliamsonHallPresetBar = lazyRegion(() => import("./WilliamsonHallPresetBar"), "Presets");
const WilliamsonHallBatchSection = lazy(() => import("./WilliamsonHallBatchSection"));

const ROW_COLS = "1fr 1fr 20px";

/** A fitted peak position or width has 8 or more digits; the box shows four decimals so it is not cut (the row keeps the full value for the fit). */
const shortDigits = (v: number): string => (Number.isFinite(v) ? String(Number(v.toFixed(4))) : String(v));

export default function WilliamsonHallSection() {
  const t = useWilliamsonHall();
  const {
    rows,
    wavelength,
    kFactor,
    instrumentalBroadening,
    windowFrom, windowTo, setWindowFrom, setWindowTo, twoThetaWindow, peaksSummary, windowRefusal,
    result,
    busy,
    error,
    canCompute,
    fittedPeakCount,
    fittedExcludedCount,
    fittedSource,
    fittedBlockedReason,
    loadFittedPeaks,
    addRow,
    removeRow,
    updateRow,
    setWavelength,
    setKFactor,
    setInstrumentalBroadening,
    compute,
    clear,
    canSaveResult,
    saveResult,
    reportSource,
  } = t;
  const reveal = useRevealAfterRun(result, busy);
  const cautions = result ? williamsonHallWarnings(williamsonHallInWindow(rows, twoThetaWindow), result, instrumentalBroadening) : [];

  return (
    <div style={{ marginTop: 10 }}>
      <WilliamsonHallPresetBar t={t} />
      {fittedPeakCount > 0 && (
        <div style={{ marginBottom: 8 }}>
          <Button size="sm" disabled={fittedBlockedReason != null} onClick={loadFittedPeaks}>
            Use fitted peaks ({fittedPeakCount})
          </Button>
          {/* The refusal is named, never silent: a greyed button with no
              reason is indistinguishable from a broken one. */}
          {fittedBlockedReason != null && (
            <span className="qzk-ds-meta" style={{ marginLeft: 8, color: "var(--text-faint)" }}>
              {fittedBlockedReason}
            </span>
          )}
          {fittedBlockedReason == null && fittedExcludedCount > 0 && (
            <span className="qzk-ds-meta" style={{ marginLeft: 8, color: "var(--text-faint)" }}>
              {fittedExcludedCount} excluded in the Peaks workshop
            </span>
          )}
        </div>
      )}
      {fittedSource && (
        <div className="qzk-ds-meta" style={{ marginBottom: 8, color: "var(--text-faint)" }}>
          {fittedSource}
        </div>
      )}
      <div className="qzk-ds-meta" style={{ display: "grid", gridTemplateColumns: ROW_COLS, gap: 6 }}>
        <span>2θ (°)</span>
        <span>FWHM (°)</span>
        <span />
      </div>
      {rows.map((row, i) => (
        <div
          key={i}
          style={{
            display: "grid",
            gridTemplateColumns: ROW_COLS,
            gap: 6,
            marginTop: 4,
            alignItems: "center",
          }}
        >
          {/* The column headers are a grid row, not <label>s, so each field
              names itself — the only way a screen reader (or a test) can tell
              row 3's FWHM from row 4's. */}
          <NumberField
            aria-label={`peak ${i + 1} 2θ`}
            value={shortDigits(row.twoTheta)}
            width={90}
            onChange={(v) => updateRow(i, { twoTheta: Number(v) || 0 })}
          />
          <NumberField
            aria-label={`peak ${i + 1} FWHM`}
            value={shortDigits(row.fwhm)}
            width={90}
            step={0.001}
            onChange={(v) => updateRow(i, { fwhm: Number(v) || 0 })}
          />
          <IconButton label="Remove peak" disabled={rows.length <= 2} onClick={() => removeRow(i)}>
            <Icon d={MINUS} />
          </IconButton>
        </div>
      ))}
      <Button size="sm" style={{ marginTop: 6 }} onClick={addRow}>
        <span><Icon d={PLUS} /> Add peak</span>
      </Button>

      {/* Which loaded peaks enter the fit: a 2θ window, blank = every peak. The saved result records it. */}
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 10, flexWrap: "wrap" }}>
        <span className="qzk-field-lbl" style={{ margin: 0 }}>2θ window (°)</span>
        <NumberField aria-label="2θ window from" value={windowFrom} width={72} placeholder="from" onChange={setWindowFrom} />
        <NumberField aria-label="2θ window to" value={windowTo} width={72} placeholder="to" onChange={setWindowTo} />
        <Button size="sm" disabled={windowFrom === "" && windowTo === ""} onClick={() => { setWindowFrom(""); setWindowTo(""); }}>All peaks</Button>
      </div>
      <div className="qzk-ds-meta" data-testid="wh-window-status" style={{ marginTop: 4, color: windowRefusal ? "var(--danger)" : "var(--text-faint)" }}>
        {windowRefusal || peaksSummary}
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "auto auto",
          gap: "6px 12px",
          marginTop: 12,
          alignItems: "center",
        }}
      >
        <label className="qzk-field-lbl" style={{ margin: 0 }}>
          Wavelength (Å)
        </label>
        <NumberField
          aria-label="Wavelength (Å)"
          value={wavelength}
          width={88}
          step={0.0001}
          onChange={(v) => setWavelength(Number(v) || 0)}
        />
        <label className="qzk-field-lbl" style={{ margin: 0 }}>
          K factor
        </label>
        <NumberField aria-label="K factor" value={kFactor} width={88} step={0.01} onChange={(v) => setKFactor(Number(v) || 0)} />
        <label className="qzk-field-lbl" style={{ margin: 0 }}>
          Instrument broadening (°)
        </label>
        <NumberField
          aria-label="Instrument broadening (°)"
          value={instrumentalBroadening}
          width={88}
          step={0.001}
          onChange={(v) => setInstrumentalBroadening(Number(v) || 0)}
        />
      </div>

      {instrumentalBroadening > 0 && (
        <div className="qzk-ds-meta" data-testid="wh-instrument-note" style={{ marginTop: 6, color: "var(--text-faint)" }}>{INSTRUMENT_IN_QUADRATURE}</div>
      )}

      <Button
        variant="primary"
        size="sm"
        style={{ marginTop: 12 }}
        disabled={busy || !canCompute}
        onClick={() => { reveal.arm(); void compute(); }}
      >
        {busy ? "Fitting…" : "Fit"}
      </Button>

      {!canCompute && !error && !windowRefusal && (
        <div className="qzk-helptext" style={{ marginTop: 10, color: "var(--text-faint)" }}>
          Enter at least 2 peaks (0 &lt; 2θ &lt; 180, FWHM &gt; 0).
        </div>
      )}
      {error && (
        <div className="qzk-ds-meta" style={{ marginTop: 10, color: "var(--danger)" }}>
          {error}
        </div>
      )}

      {result && (
        <div ref={reveal.ref} style={{ marginTop: 12 }}>
          <DataTable
            columns={["result", "value"]}
            rows={[
              [
                "Grain size",
                result.grain_size_nm == null
                  ? "undefined (intercept ≤ 0)"
                  : `${fmt(result.grain_size_nm)} nm`,
              ],
              ["Microstrain", fmt(result.microstrain)],
              ["R²", fmt(result.r2)],
              ...(twoThetaWindow ? [["Peaks used", peaksSummary]] : []),
            ]}
          />
          {cautions.map((text) => (
            <div key={text} className="qzk-ds-meta" style={{ marginTop: 6, color: "var(--warn)" }}>{text}</div>
          ))}
          {!(instrumentalBroadening > 0) && (
            <div className="qzk-ds-meta" style={{ marginTop: 6, color: "var(--text-faint)" }}>{NO_INSTRUMENT_WIDTH}</div>
          )}
          <Button size="sm" style={{ marginTop: 8 }} onClick={clear}>
            Clear result
          </Button>
          <Button variant="primary" size="sm" style={{ marginTop: 8, marginLeft: 6 }}
            disabled={!canSaveResult} onClick={saveResult}>
            Save result
          </Button>
          <AddToReportButton style={{ marginTop: 8, marginLeft: 6 }} disabled={!reportSource} build={() => reportSource?.() ?? null} />
        </div>
      )}
      <Suspense fallback={<div className="qzk-ds-meta" style={{ marginTop: 12 }}>Loading comparison tools…</div>}>
        <WilliamsonHallBatchSection fallbackWavelengthA={wavelength} kFactor={kFactor}
          instrumentalBroadeningDeg={instrumentalBroadening} twoThetaWindow={twoThetaWindow}
          windowProblem={williamsonHallWindowProblem(windowFrom, windowTo)} />
      </Suspense>
    </div>
  );
}
