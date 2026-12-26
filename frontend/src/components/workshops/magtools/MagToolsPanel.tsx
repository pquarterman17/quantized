// Magnetometry tools workshop — view. A draggable ToolWindow with two transforms:
// "Background" removes a linear background — the one-sided high-T fit for M(T),
// the two-tail susceptibility removal + re-centring for an M(H) loop, chosen by
// what the x axis declares itself to be (BUG-021); "Units" converts the field
// unit and normalizes the moment on an explicit basis (NormalizationPane,
// MAIN_PLAN #42). Each writes a new dataset to the library.
// Thin — all state/logic lives in the hook; the math is golden in calc.magnetometry.

import ToolWindow from "../../overlays/ToolWindow";
import { Checkbox } from "../../primitives/Checkbox";
import { NumberField } from "../../primitives/NumberField";
import { SegmentedControl } from "../../primitives/SegmentedControl";
import { Button, Select } from "../../primitives";
import { fmtNum } from "../../../lib/format";
import { useToolReopen } from "../../../store/toolReopen";
import { useApp } from "../../../store/useApp";
import ReopenBanner from "../resultcommit/ReopenBanner";
import { useReopenScope } from "../resultcommit/useReopenSession";
import { MAG_REOPEN_TOOLS, magReopenKey } from "./magReopen";
import {
  DEFAULT_AUTO_FRACTION,
  DEFAULT_HI_FRACTION,
  useMagTools,
  type MagBgMode,
  type MagTab,
} from "./useMagTools";
import MagInputSummary from "./MagInputSummary";
import DemagCorrectionPane from "./DemagCorrectionPane";
import CurieWeissPane from "./CurieWeissPane";
import TransitionPane from "./TransitionPane";
import MagComparePane from "./MagComparePane";
import MagDerivedPane from "./MagDerivedPane";
import MagIsothermPane from "./MagIsothermPane";
import { useMagIsotherms } from "./useMagIsotherms";
import { useMagDerived } from "./useMagDerived";
import MagBackgroundBatch from "./MagBackgroundBatch";
import NormalizationPane from "./NormalizationPane";
import { useMagNormalization } from "./useMagNormalization";
import { OutOfDateNote } from "../workbench/WorkbenchParts";
import Icon from "../../primitives/Icon";
import { ARROW_RIGHT } from "../../../lib/glyphPathsPanels";

const BG_MODE_OPTS: { value: MagBgMode; label: string }[] = [
  { value: "auto", label: "Auto-detect" },
  { value: "mt", label: "M(T) — high-T tail" },
  { value: "mh", label: "M(H) — hysteresis loop" },
];

/** What the selected path actually does, in one sentence. The M(T) wording is
 *  only true of the M(T) path — saying it over a loop is how the wrong
 *  analysis went unnoticed. */
function bgDescription(path: "mt" | "mh" | null, reason: string): string {
  if (path === "mt") return "Fits a line to the high-T tail of M(T) and subtracts it.";
  if (path === "mh")
    return "Fits both saturated tails of the M(H) loop, removes the average susceptibility χ·H, and re-centers the loop on its saturation midpoint.";
  return `Cannot tell M(T) from M(H) — ${reason}. Pick the data type to continue.`;
}

/** Lane RO3: the Units, Internal field and Curie–Weiss results reopen here. A new
 *  session remounts the body (every tab hook seeds from it at mount) and closing
 *  the window ends the sessions. */
export default function MagToolsPanel() {
  const key = useToolReopen((s) => magReopenKey(s.sessions));
  useReopenScope(MAG_REOPEN_TOOLS.background);
  useReopenScope(MAG_REOPEN_TOOLS.units);
  useReopenScope(MAG_REOPEN_TOOLS.demag);
  useReopenScope(MAG_REOPEN_TOOLS["curie-weiss"]);
  useReopenScope(MAG_REOPEN_TOOLS.transition);
  return <MagToolsBody key={key} />;
}

function MagToolsBody() {
  const setOpen = useApp((s) => s.setMagToolsOpen);
  const m = useMagTools();
  // Owned here, not inside the pane: the pane unmounts on every tab switch,
  // and the user's basis, profile, output unit and readout must survive it.
  const norm = useMagNormalization();
  const derived = useMagDerived();
  const isotherms = useMagIsotherms();
  // The readout's units: a slope/χ is moment per x, an intercept/offset is moment.
  const xU = m.source ? (m.source.fromField ?? m.source.xUnit) : "";
  const mU = m.source?.fromMoment ?? "";
  const perX = mU && xU ? ` ${mU}/${xU}` : "";
  const inM = mU ? ` ${mU}` : "";

  return (
    <ToolWindow id="magtools" title="Magnetometry" width={560} onClose={() => setOpen(false)}>
      <SegmentedControl<MagTab>
        className="qz-seg-wrap" // eight tabs: wrap to a second row rather than clip at the window edge
        options={[
          { value: "background", label: "Background" },
          { value: "units", label: "Units" },
          { value: "demag", label: "Internal field" },
          { value: "curie-weiss", label: "Curie–Weiss" },
          { value: "transition", label: "Transition" },
          { value: "compare", label: "Compare" },
          { value: "derived", label: "Derived" },
          { value: "isotherms", label: "Isotherms" },
        ]}
        value={m.tab}
        onChange={m.setTab}
      />

      {!m.active && (
        <div className="qzk-helptext" style={{ marginTop: 12, color: "var(--text-faint)" }}>
          Select a dataset first.
        </div>
      )}

      {m.active && m.tab !== "compare" && m.tab !== "isotherms" && <MagInputSummary use={m.tab === "curie-weiss" || m.tab === "transition" ? "analysis" : m.tab === "background" ? "background" : "convert"} fitRows={m.fitRows} />}

      {m.tab === "background" ? (
        <div style={{ marginTop: 12 }}>
          <ReopenBanner tool="mag-background" />
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
            <label className="qzk-field-lbl" style={{ margin: 0 }} htmlFor="magbg-mode">
              Data type
            </label>
            <Select
              id="magbg-mode"
              options={BG_MODE_OPTS}
              value={m.bgMode}
              onChange={(e) => m.setBgMode(e.target.value as MagBgMode)}
            />
          </div>
          <div className="qzk-ds-meta" style={{ color: "var(--text-faint)", marginBottom: 10 }}>
            {bgDescription(m.bgPath, m.detection.reason)}
            {m.bgMode === "auto" && m.bgPath && ` (${m.detection.reason})`}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            {m.bgPath === "mh" ? (
              <>
                <label className="qzk-field-lbl" style={{ margin: 0 }} htmlFor="magbg-frac">
                  High-field fraction
                </label>
                <NumberField
                  id="magbg-frac"
                  value={m.hiFraction}
                  width={64}
                  step={0.05}
                  onChange={(v) =>
                    m.setHiFraction(Math.min(1, Math.max(0.01, Number(v) || DEFAULT_HI_FRACTION)))
                  }
                />
              </>
            ) : (
              <>
                <label className="qzk-field-lbl" style={{ margin: 0 }} htmlFor="magbg-frac">
                  High-T fraction
                </label>
                <NumberField
                  id="magbg-frac"
                  value={m.autoFraction}
                  width={64}
                  step={0.05}
                  onChange={(v) =>
                    m.setAutoFraction(
                      Math.min(1, Math.max(0.01, Number(v) || DEFAULT_AUTO_FRACTION)),
                    )
                  }
                />
              </>
            )}
          </div>
          <div style={{ marginTop: 10 }}>
            <Checkbox checked={m.fitRows === "all"} onChange={(on) => m.setFitRows(on ? "all" : "analysis-view")}>Use excluded/filtered rows</Checkbox>
          </div>
          <div style={{ marginTop: 12 }}>
            <Button
              variant="primary"
              size="sm"
              disabled={!m.active || m.busy || !m.bgPath} disabledReason={!m.active ? "Select a dataset first." : m.busy ? "Still working; wait for it to finish." : !m.bgPath && "Choose a background file."}
              onClick={() => void m.subtractBackground()}
            >
              {m.busy ? "Working…" : <span>Subtract background <Icon d={ARROW_RIGHT} /></span>}
            </Button>
          </div>
          {m.fitStale && (
            <OutOfDateNote block>the data, plot or settings changed after this fit. Subtract again.</OutOfDateNote>
          )}
          {m.fit && (
            <div className="qzk-ds-meta" style={{ marginTop: 10, color: "var(--text-faint)" }}>
              {m.fit.kind === "mh"
                ? `removed: χ ${fmtNum(m.fit.slope)}${perX}, offset ${fmtNum(m.fit.offset)}${inM}`
                : `fit: slope ${fmtNum(m.fit.slope)}${perX}, intercept ${fmtNum(m.fit.intercept)}${inM}`}
            </div>
          )}
          <MagBackgroundBatch active={m.active} bgMode={m.bgMode} autoFraction={m.autoFraction} hiFraction={m.hiFraction} fitRows={m.fitRows} />
        </div>
      ) : m.tab === "units" ? (
        <NormalizationPane n={norm} />
      ) : m.tab === "demag" ? <DemagCorrectionPane /> : m.tab === "compare" ? <MagComparePane /> : m.tab === "derived" ? <MagDerivedPane d={derived} /> : m.tab === "isotherms" ? <MagIsothermPane s={isotherms} /> : m.tab === "transition" ? <TransitionPane /> : <CurieWeissPane />}

      {m.tab === "background" && m.warning && (
        <div className="qzk-ds-meta" style={{ marginTop: 10, color: "var(--warn)" }}>
          {m.warning}
        </div>
      )}
      {m.tab === "background" && m.error && (
        <div className="qzk-ds-meta" style={{ marginTop: 10, color: "var(--danger)" }}>
          {m.error}
        </div>
      )}
    </ToolWindow>
  );
}
