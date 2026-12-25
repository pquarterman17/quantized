// Curve Fit's sticky header (UX-F, audit 7 finding 4): the model and the body
// tabs Setup · Results · Advanced. The Fit button and the fit's status are the
// tool's sticky footer (./CurveFitFooter.tsx), so both stay in view however far
// the results scroll.

import { useState, type ReactNode } from "react";

import { Button } from "../../primitives";
import { onTabListKeyDown } from "../../../lib/tabListKeys";
import ModelCombobox from "../modelpicker/ModelCombobox";
import { CUSTOM_GROUP, type ModelGroup, type ModelOption } from "../../../lib/fitModelCatalog";

export type CurveFitTab = "setup" | "results" | "advanced";

export const CURVE_FIT_TABS: readonly { id: CurveFitTab; label: string }[] = [
  { id: "setup", label: "Setup" },
  { id: "results", label: "Results" },
  { id: "advanced", label: "Advanced" },
];

/** The id of a tab / its panel, for aria-controls and aria-labelledby. */
export const cfTabId = (t: CurveFitTab) => `qz-cf-tab-${t}`;
export const cfPanelId = (t: CurveFitTab) => `qz-cf-panel-${t}`;

/** One tab's panel: hidden, never unmounted, once shown -- a running batch or
 *  an open report survives a tab switch. A `lazy` panel renders nothing until its
 *  tab is first shown, so its lazy chunks load only then. */
export function CurveFitTabPanel({ id, tab, lazy = false, children }: { id: CurveFitTab; tab: CurveFitTab; lazy?: boolean; children: ReactNode }) {
  const [seen, setSeen] = useState(tab === id);
  if (tab === id && !seen) setSeen(true);
  return (
    <div className="qz-cf-panel" role="tabpanel" id={cfPanelId(id)} aria-labelledby={cfTabId(id)} hidden={tab !== id}>
      {!lazy || seen ? children : null}
    </div>
  );
}

/** The model row: label, the Global fit toggle and the model picker. */
export function CurveFitModelPicker({
  groups,
  custom,
  value,
  onChange,
  globalMode,
  onGlobalMode,
}: {
  groups: readonly ModelGroup[];
  /** "Custom equation…" and the saved equations, last, under their own heading. */
  custom: readonly ModelOption[];
  value: string;
  onChange: (value: string) => void;
  globalMode: boolean;
  onGlobalMode: () => void;
}) {
  return (
    <>
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between" }}>
        <label className="qzk-field-lbl" style={{ margin: 0 }}>Model</label>
        <Button
          size="sm"
          variant="ghost"
          pressed={globalMode}
          aria-pressed={globalMode}
          title="Fit one model to several series with shared parameters"
          onClick={onGlobalMode}
        >
          Global fit
        </Button>
      </div>
      <ModelCombobox label="Model" value={value} onChange={onChange} groups={[...groups, { group: CUSTOM_GROUP, options: [...custom] }]} />
    </>
  );
}

export interface CurveFitHeaderProps {
  /** Model label row + picker (shared with the global and equation modes). */
  modelPicker: ReactNode;
  /** The fit range line under the picker (./FitRangeBar). */
  range?: ReactNode;
  /** The registry-model body tabs; absent in modes that carry their own. */
  tabs?: { tab: CurveFitTab; onTab: (t: CurveFitTab) => void };
}

export default function CurveFitHeader({ modelPicker, range, tabs }: CurveFitHeaderProps) {
  return (
    <>
      {modelPicker}
      {range}
      {tabs && (
        // Roving tablist, AUTOMATIC activation: every panel stays mounted (a
        // running batch or an open report survives a tab switch), so it is cheap.
        <div className="qz-cf-tabs" role="tablist" aria-label="Curve Fit sections" onKeyDown={(e) => onTabListKeyDown(e, true)}>
          {CURVE_FIT_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={cfTabId(t.id)}
              aria-selected={tabs.tab === t.id}
              aria-controls={cfPanelId(t.id)}
              tabIndex={tabs.tab === t.id ? 0 : -1}
              className={`qzk-tab${tabs.tab === t.id ? " active" : ""}`}
              onClick={() => tabs.onTab(t.id)}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
