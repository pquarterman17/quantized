// Baseline workshop — view. A draggable ToolWindow: pick a method (ALS / rolling
// ball / modpoly / SNIP / anchors / Shirley / XRD low-angle / analytic
// polynomials), tune its key params, and estimate the background under the
// active dataset. The baseline overlays on the plot; "Subtract" writes a new
// background-subtracted dataset to the library, while the anchor method's
// "Apply −BG" subtracts through the corrections chokepoint (replayable step +
// recalc DAG). Thin — logic lives in the hook.

import ToolFooter from "../../overlays/ToolFooter";
import ToolWindow from "../../overlays/ToolWindow";
import ReopenBanner from "../resultcommit/ReopenBanner";
import { useReopenScope } from "../resultcommit/useReopenSession";
import { NumberField } from "../../primitives/NumberField";
import { Button, Select } from "../../primitives";
import { Checkbox } from "../../primitives/Checkbox";
import OverlayOutputsButton from "../OverlayOutputsButton";
import { lazyRegion } from "../../../lib/lazyRegion";
import { xUnitOf } from "../../../lib/errorRoles";
import type { Dataset } from "../../../lib/types";
import { useApp } from "../../../store/useApp";
import { WorkbenchMessage, WorkbenchPreviewFrame } from "../workbench/WorkbenchParts";
import AnalysisRangeSection from "../analysisselection/AnalysisRangeSection";
import { columnName, plotXMismatch } from "../analysisselection/plotXGuard";
import BaselineInputSummary from "./BaselineInputSummary";
import BaselineBatchSection from "./BaselineBatchSection";
import BaselineByLevel from "./BaselineByLevel";
import { ANCHOR_INTERPOLATIONS, BASELINE_METHODS, type BaselineMethod } from "./baselineMethods";
import { useBaseline, type BaselineParams } from "./useBaseline";
import Icon from "../../primitives/Icon";
import { MARQUEE } from "../../../lib/glyphPathsPanels";

// Named settings: the shared preset bar, lazy.
const BaselinePresetBar = lazyRegion(() => import("./BaselinePresetBar"), "Presets");

const METHOD_LABELS: Record<BaselineMethod, string> = {
  als: "Asymmetric least squares",
  rollingball: "Rolling ball",
  modpoly: "Modified polynomial",
  snip: "SNIP",
  region: "Fit from region",
  anchor: "Anchor points",
  shirley: "Shirley (XPS/XAS)",
  xrdla: "XRD low-angle (1/x)",
  linear: "Linear",
  quadratic: "Quadratic",
  poly: "Polynomial (n)",
};
const METHODS = BASELINE_METHODS.map((value) => ({ value, label: METHOD_LABELS[value] }));

// Anchor interpolation choices (the list lives in ./baselineMethods).
const ANCHOR_LABELS: Record<(typeof ANCHOR_INTERPOLATIONS)[number], string> = {
  pchip: "pchip (shape-preserving)",
  linear: "linear",
  spline: "spline",
};
const ANCHOR_METHODS = ANCHOR_INTERPOLATIONS.map((value) => ({ value, label: ANCHOR_LABELS[value] }));

interface ParamField {
  label: string;
  key: keyof BaselineParams;
  step?: number;
  allowEmpty?: boolean; // empty input -> NaN (region box edges: NaN = full range)
  placeholder?: string;
}

/** Which numeric param fields each method exposes (the anchor method's
 *  interpolation Select is separate — it isn't a NumberField). */
const FIELDS: Record<BaselineMethod, ParamField[]> = {
  als: [
    { label: "Smoothness λ", key: "lam" },
    { label: "Asymmetry p", key: "p", step: 0.001 },
  ],
  rollingball: [{ label: "Radius (points)", key: "radius" }],
  modpoly: [{ label: "Poly order", key: "order" }],
  snip: [{ label: "Window (X units)", key: "maxWindowDeg", step: 0.1 }],
  region: [
    { label: "Box x-min", key: "regionXMin", allowEmpty: true, placeholder: "auto" },
    { label: "Box x-max", key: "regionXMax", allowEmpty: true, placeholder: "auto" },
    // Optional 2-D y-box (MATLAB `onBGMouseUp` parity, GAP #96/#20): unlike
    // the x edges, empty here means "no y constraint" — never a full-range
    // default — so the placeholder reads "none", not "auto". This doubles
    // as the region readout: a drag that carried a y-range fills these in.
    { label: "Box y-min", key: "regionYMin", allowEmpty: true, placeholder: "none" },
    { label: "Box y-max", key: "regionYMax", allowEmpty: true, placeholder: "none" },
    { label: "Poly order", key: "order" },
  ],
  anchor: [],
  shirley: [{ label: "Max iterations", key: "maxIter" }],
  xrdla: [],
  linear: [],
  quadratic: [],
  poly: [{ label: "Poly order", key: "order" }],
};

/** SNIP's window is in the X column's own units: name them when known. */
function windowLabel(fallback: string, active: Dataset | null, xKey: number | null): string {
  const unit = !active ? "" : xKey === null ? xUnitOf(active.data.metadata) : (active.data.units[xKey] ?? "");
  return unit ? `Window (${unit})` : fallback;
}

function BaselinePanelBody() {
  const setOpen = useApp((s) => s.setBaselineOpen);
  const plotX = useApp((s) => s.xKey);
  const {
    active, method, params, baseline, busy, error, anchors, binding,
    setMethod, setParams, compute, subtract, subtractDisabledReason, clear, pickRegion, clearAnchors, applyAnchors,
    applyToSelected, selectedCount, batchOutputIds, replacing, estimateStale, estimating, fromResult, warning,
  } = useBaseline();

  // The footer's verb: Estimate, then Subtract baseline (anchors need no estimate). A stale estimate is Estimate again.
  const canSubtract = !!active && (method === "anchor" ? anchors.length >= 2 : !!baseline && !estimateStale);

  const close = () => {
    clear();
    setOpen(false);
  };

  return (
    <ToolWindow id="baseline" title="Baseline" width={320} dockable onClose={close}>
      <ReopenBanner tool="baseline-subtract" />
      <BaselinePresetBar b={{ method, params, setMethod, setParams, busy }} fromResult={fromResult} />
      <label className="qzk-field-lbl">Method</label>
      <Select
        aria-label="Baseline method"
        options={METHODS}
        value={method}
        onChange={(e) => setMethod(e.target.value as BaselineMethod)}
      />

      {binding ? <BaselineInputSummary binding={binding} /> : (
        <div className="qzk-hint" style={{ marginTop: 6 }}>Select a plotted Y channel</div>
      )}
      <AnalysisRangeSection
        toolId="baseline" active={active} noun="Baseline range" testId="baseline-range"
        xName={active && binding ? columnName(active, binding.xKey) : undefined}
        dragDisabled={active && binding ? plotXMismatch(active, binding.xKey, plotX) : undefined}
      />

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "auto auto",
          gap: "6px 12px",
          marginTop: 10,
          alignItems: "center",
        }}
      >
        {FIELDS[method].map((f) => {
          const label = f.key === "maxWindowDeg" ? windowLabel(f.label, active, binding?.xKey ?? null) : f.label;
          return (
            <span key={f.key} style={{ display: "contents" }}>
              <label className="qzk-field-lbl" style={{ margin: 0 }}>
                {label}
              </label>
              <NumberField aria-label={label}
                value={Number.isFinite(params[f.key] as number) ? (params[f.key] as number) : ""}
                width={88}
                step={f.step}
                placeholder={f.placeholder}
                onChange={(v) => {
                  if (f.allowEmpty && v.trim() === "") {
                    setParams({ [f.key]: Number.NaN });
                    return;
                  }
                  setParams({ [f.key]: Number(v) || 0 });
                }}
              />
            </span>
          );
        })}
      </div>

      {method === "modpoly" && (
        <Checkbox checked={params.fitX === 1} onChange={(on) => setParams({ fitX: on ? 1 : undefined })}>
          Fit against X (for unevenly spaced X)
        </Checkbox>
      )}

      {method === "region" && (
        <Button
          size="sm"
          disabled={!active}
          onClick={pickRegion}
          style={{ marginTop: 10, width: "100%" }}
        >
          <span><Icon d={MARQUEE} /> Pick range on plot</span>
        </Button>
      )}

      {method === "anchor" && (
        <>
          <label className="qzk-field-lbl" style={{ marginTop: 10 }}>
            Interpolation
          </label>
          <Select aria-label="Interpolation"
            options={ANCHOR_METHODS}
            value={params.anchorMethod}
            onChange={(e) => setParams({ anchorMethod: e.target.value })}
          />
          <div className="qzk-ds-meta" style={{ marginTop: 8, color: "var(--text-faint)" }}>
            ◇ Click the graph to place anchors ({anchors.length} placed); drag a
            marker to move it, click it to remove it.
          </div>
          <Button
            size="sm"
            disabled={anchors.length === 0}
            onClick={clearAnchors}
            style={{ marginTop: 8, width: "100%" }}
          >
            Clear anchors
          </Button>
        </>
      )}

      {selectedCount >= 2 && (
        <Button
          size="sm"
          disabled={busy || method === "anchor"}
          title={method === "anchor" ? "Anchors are placed on one spectrum; pick another method to batch" : "Same method and parameters on each selected dataset; one undo step"}
          onClick={() => void applyToSelected()}
          style={{ marginTop: 8, width: "100%" }}
        >
          {`Create for ${selectedCount} selected sheets`}
        </Button>
      )}
      <OverlayOutputsButton ids={batchOutputIds} />
      <BaselineByLevel b={{ method, params }} />
      <BaselineBatchSection b={{ method, params }} />

      {!active && (
        <div className="qzk-helptext" style={{ marginTop: 10, color: "var(--text-faint)" }}>
          Select a dataset first.
        </div>
      )}
      <WorkbenchMessage error={error} />
      {baseline && !error && (
        <div style={{ marginTop: 10 }}>
          {warning && (
            <div className="qzk-ds-meta" role="status" style={{ marginBottom: 6, color: "var(--warn)" }}>
              {warning}
            </div>
          )}
          <WorkbenchPreviewFrame stale={estimateStale} loading={estimating}>
            <div className="qzk-ds-meta" style={{ color: "var(--text-faint)", whiteSpace: "normal" }}>
              {method === "anchor"
                ? "Baseline overlaid — Subtract baseline applies it as a correction step."
                : "Baseline overlaid — Subtract baseline creates a new worksheet."}
            </div>
          </WorkbenchPreviewFrame>
        </div>
      )}
      <ToolFooter
        status={canSubtract && replacing ? `Replaces “${replacing}”.` : undefined}
        primary={canSubtract
          ? { label: "Subtract baseline", busy, busyLabel: "Subtracting…", run: () => void (method === "anchor" ? applyAnchors() : subtract()), disabledReason: method === "anchor" ? null : subtractDisabledReason }
          : { label: "Estimate", busy, busyLabel: "Estimating…", run: () => void compute(), disabledReason: active ? null : "Select a dataset first." }}
      >
        {canSubtract && <Button size="sm" disabled={busy} onClick={() => void compute()}>Estimate</Button>}
      </ToolFooter>
    </ToolWindow>
  );
}

/** Remounts the body for each "Open in <tool>" session (it seeds once, at mount). */
export default function BaselinePanel() {
  return <BaselinePanelBody key={useReopenScope("baseline-subtract")} />;
}
