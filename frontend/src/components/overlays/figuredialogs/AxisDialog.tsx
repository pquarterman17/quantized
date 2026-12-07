// Origin's Axis dialog (figures-audit #6): double-click an axis on the Stage
// (or Plot ▸ "Axis…") to edit its scale, limits, major increment, minor
// tick count, tick direction, tick-label number format, divide-by factor,
// fonts and (Y / Y2) an axis break in one place -- for X, Y and the secondary
// Y2 axis -- plus (gap-audit-2 #5) reverse, the axis' own grid, X label
// rotation, an outward offset and a top X axis showing 1/T, d-spacing or a
// linear map of X -- and (gap audit 4 G17) log2 and probability scales,
// custom tick positions and labels, and an axis crossing the other at a
// value (Origin's "axis position at"). Every field is
// an existing view field (axisDialogModel.ts), and the export carries the
// same values (`axisFmtParam` -> `calc/axis_extras.py`), so screen and
// export agree. Each axis tab keeps its own draft (switching X / Y / Y2 loses
// nothing). Apply commits every edited axis and keeps the popup open, OK
// applies and closes, Cancel closes and keeps what was applied; the whole popup
// session is ONE undo step (plan item 44, figuredialogs/useApplySession.ts).

import { useMemo, useState, type ReactNode } from "react";

import type { AxisId, AxisTab } from "../../../store/figureDialogs";
import { useActiveDataset, useApp } from "../../../store/useApp";
import type { TickMode } from "../../../lib/types";
import { editsY2Format, followYFormat, pickY2Scale, tickModeOptions } from "../../../lib/axisDialogParity";
import ApplyButtons from "./ApplyButtons";
import PopupTabs from "./PopupTabs";
import { SegmentedControl } from "../../primitives/SegmentedControl";
import AxisLabelsTab from "./AxisLabelsTab";
import AxisLinesTab from "./AxisLinesTab";
import AxisBreakTable from "./AxisBreakTable";
import AxisAutoRange from "./AxisAutoRange";
import AxisColorField from "./AxisColorField";
import AxisTopOwn from "./AxisTopOwn";
import AxisTitleField from "./AxisTitleField";
import AxisTitleLook, { TopTitleLook } from "./AxisTitleLook";
import { titleLookWhy, titleStyleWhy } from "../../../lib/titleLookWhy";
import { useApplySession } from "../../../lib/useApplySession";
import { currentAxisDraft, followingY2Draft } from "../../../lib/figureDialogActions";
import { axisDraftsErrors, commitAxisDrafts, type AxisDrafts } from "../../../lib/axisDraftsCommit";
import type { AxisDraft } from "../../../lib/axisDialogModel";
import { NUM_LOOKS } from "../../../lib/axisNumberLook";
import { axisColumns, catRefusal } from "../../../lib/catRefusal";
import { defaultDenseChannels } from "../../../lib/plotdata";
import { statAxisWhy } from "../../../lib/statAxisFields";
import { PAGE_AXES } from "../../../lib/pageAxisWhy";

import { spatialPanelsOf } from "../../../lib/composition";
import { axisDraft } from "../../../lib/axisDialogModel";
import { useProbNote } from "./useProbNote";
import { commitPanelAxes, currentPanelDraft, currentPanelGrid, panelAxisErrors, panelAxisWhy, type PanelAxisDrafts } from "../../../lib/panelAxisCommit";
import { commitPanelFrame, commitPlotFrame, currentPanelFrame, currentPlotFrame, frameDraftOf, frameErrors } from "../../../lib/panelFrameEdit";
import PanelFrameRow from "./PanelFrameRow";
import { resetAllPanelViews, resetPanelView } from "../../../store/panelViewSet";
import { APPLY_TO, applyTargets, type ApplyTo } from "../../../lib/panelApplyTo";
import { usePanelScope } from "./usePanelScope";
import PanelLinkRow from "./PanelLinkRow";
import AxisTextInput from "./AxisTextInput";
import type { SizePresetKind } from "../../../lib/sizePresets";
import { linkDraftOf, linkErrors, linkedRange, type LinkDrafts } from "../../../lib/panelLinkEdit";
import DialogSubject from "./DialogSubject";

const AXIS_NAMES: Record<AxisId, string> = { x: "X axis", y: "Y axis", y2: "Y2 (right) axis" };
const SECTIONS = ["scale", "lines", "labels"] as const;
const SECTION_NAMES = { scale: "Scale & text", lines: "Line & ticks", labels: "Labels" } as const;

const SCALES: { value: AxisDraft["scale"]; label: string }[] = [
  { value: "linear", label: "Linear" },
  { value: "log", label: "Log10" },
  { value: "ln", label: "Ln" },
  { value: "log2", label: "Log2" },
  { value: "reciprocal", label: "Reciprocal (1/x)" },
  { value: "probit", label: "Probability (0–1)" },
  { value: "probitPct", label: "Probability (%)" },
  { value: "probitZ", label: "Probit (z + 5)" },
  { value: "logit", label: "Logit" },
  { value: "offsetRecip", label: "Offset reciprocal" },
  { value: "category", label: "Category (the column's levels)" },
];
/** The scales a statistics plot draws (the others are not offered there). */
const LOG_SCALES: readonly string[] = ["linear", "log", "ln", "log2"];
const MODES: { value: TickMode; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "fixed", label: "Decimal" },
  { value: "sci", label: "Scientific" },
  { value: "eng", label: "Engineering" },
];
const GRID_LINES: { value: AxisDraft["gridLines"]; label: string }[] = [
  { value: "plot", label: "As the plot (Grid on/off)" },
  { value: "none", label: "None" },
  { value: "major", label: "Major" },
  { value: "minor", label: "Minor" },
  { value: "both", label: "Major & minor" },
];
const DASHES: { value: AxisDraft["gridDash"]; label: string }[] = [
  { value: "solid", label: "Solid" },
  { value: "dash", label: "Dash" },
  { value: "dot", label: "Dot" },
  { value: "dashdot", label: "Dash dot" },
  { value: "dashdotdot", label: "Dash dot dot" },
  { value: "shortdash", label: "Short dash" },
  { value: "shortdot", label: "Short dot" },
  { value: "shortdashdot", label: "Short dash dot" },
];
const TOP_KINDS: { value: AxisDraft["topKind"]; label: string }[] = [
  { value: "none", label: "None" },
  { value: "reciprocal", label: "Reciprocal (factor / x), e.g. 1/T" },
  { value: "dspacing", label: "d-spacing from 2θ (λ / 2 sin θ)" },
  { value: "linear", label: "Linear (factor · x + shift)" },
  { value: "expr", label: "Expression of x, e.g. 1240/x" },
];
/** Cu Kα1, Å: the usual lab diffractometer, prefilled for d-spacing. */
const CU_KALPHA = "1.5406";
const TICKS: { value: AxisDraft["ticks"]; label: string }[] = [
  { value: "out", label: "Out" },
  { value: "in", label: "In" },
  { value: "both", label: "In & out" },
  { value: "none", label: "None" },
];

function Row({ label, children, mark }: { label: string; children: ReactNode; mark?: string | null }) {
  return (
    <label className="qzk-field-lbl" style={{ display: "grid", gridTemplateColumns: "130px 1fr", alignItems: "center", gap: 8 }}>
      <span>{label}{mark ? <span title={mark} aria-label={mark} style={{ color: "var(--accent)", marginLeft: 4 }}>●</span> : null}</span>
      {children}
    </label>
  );
}

const PANEL_SCALES = ["linear", "log"];

export default function AxisDialog({ axis, scope, tab, onClose }: { axis: AxisId; scope?: { panel: string }; tab?: AxisTab; onClose: () => void }) {
  const ctx = usePanelScope(scope);
  const onPage = useApp((s) => !scope && spatialPanelsOf(s.composition) !== null); // the page-level popup of an imported page
  // On a statistics plot a field its plot type cannot draw is greyed out with the reason (`lib/statAxisFields`).
  const stat = useApp((s) => (!scope && s.statMode && !s.polarMode ? (s.statPicks.mode ?? "box") : null));
  const turned = useApp((s) => s.statPicks.dist2Extra?.qq?.orientation === "data" || !!s.statPicks.lollipopHoriz); // a Q-Q sample on X, a lollipop lying down
  const hasY2 = useApp((s) => !scope && (s.y2Keys?.length ?? 0) > 0 && !(s.statMode && !s.polarMode));
  const frame = useApp((s) => s.showAxisBox), plain = useApp((s) => !s.statMode && !s.stackMode && !s.polarMode && s.facetKey === null && s.composition === null); // a plot whose own frame the stage can draw
  const blocked = useApp((s) => (scope ? "an imported panel takes these from the page: set them on the page's Axis popup." : s.statMode ? "not on a statistics plot yet." : s.facetKey !== null ? "not on small-multiples panels yet." : null));
  const lookWhy = useApp((s) => (scope ? "An imported panel's title takes its look from the page" : titleLookWhy(s)));
  const styleWhy = useApp((s) => (scope ? "An imported panel's title takes its look from the page" : titleStyleWhy(s)));
  const rightTaken = useApp((s) => (s.y2Keys?.length ?? 0) > 0 || (s.yAxes?.length ?? 0) > 0);
  const [section, setSection] = useState<(typeof SECTIONS)[number]>(tab === "labels" && blocked ? "scale" : tab ?? "scale") // a Tick labels tab that is greyed out here (statistics, imported panel) is not the place to land;
  const [current, setCurrent] = useState<AxisId>(axis);
  // One draft per axis tab, made the first time the tab is shown.
  const fresh = (a: AxisId): AxisDraft => {
    return (scope && (a === "x" || a === "y") ? currentPanelDraft(scope.panel, a) : null) ?? currentAxisDraft(a);
  };
  const [drafts, setDrafts] = useState<AxisDrafts>(() => ({ [axis]: fresh(axis) }));
  const [grid, setGrid] = useState<boolean>(() => ctx?.grid ?? false);
  const [panelFrame, setFrame] = useState(() => frameDraftOf(ctx ? ctx.own?.frame : currentPlotFrame()));
  const [applyTo, setApplyTo] = useState<ApplyTo>("panel");
  const [links, setLinks] = useState<LinkDrafts>(() => (ctx ? { x: linkDraftOf(ctx, "x"), y: linkDraftOf(ctx, "y") } : {}));
  const following = (a: AxisId) => (ctx && (a === "x" || a === "y") && links[a]?.to ? ctx.all.findIndex((p) => p.key === links[a]!.to) + 1 : 0);
  const draft = drafts[current] ?? fresh(current);
  const setDraft = (f: (d: AxisDraft) => AxisDraft) => setDrafts((all) => ({ ...all, [current]: f(all[current] ?? fresh(current)) }));
  const pickX = useApp((s) => s.xKey), pickY = useApp((s) => s.yKeys), pickY2 = useApp((s) => s.y2Keys); // the plotted columns (a Category axis needs levels in them)
  const catData = useActiveDataset()?.data;
  const xCat = drafts.x?.scale === "category", yCat = drafts.y?.scale === "category", y2Cat = drafts.y2?.scale === "category" && !drafts.y2.sameAsY;
  const catErrors = useMemo(() => {
    if (!catData) return [];
    const view = { xKey: pickX, yKeys: pickY, y2Keys: pickY2 }, all = defaultDenseChannels(catData, pickX);
    return [xCat && catRefusal(catData, axisColumns(view, "x", all), true), yCat && catRefusal(catData, axisColumns(view, "y", all), true), y2Cat && catRefusal(catData, axisColumns(view, "y2", all), true)].filter((m): m is string => !!m);
  }, [catData, xCat, yCat, y2Cat, pickX, pickY, pickY2]); // P6: the column of a Category axis must have levels to show
  const probNote = useProbNote(catData, draft.scale, current, pickX, pickY, pickY2);
  const errors = [...(ctx ? [...panelAxisErrors(drafts as PanelAxisDrafts, ctx), ...linkErrors(ctx, links), ...frameErrors(panelFrame)] : [...axisDraftsErrors(drafts), ...(plain ? frameErrors(panelFrame) : [])]), ...catErrors];
  // a field the panel overrides: marked, with the import's value in its tooltip
  const mark = (k: keyof AxisDraft): string | null => {
    if (!ctx || (current !== "x" && current !== "y")) return null;
    const now = axisDraft(ctx.view, current)[k];
    const was = axisDraft(ctx.baseView, current)[k];
    return JSON.stringify(now) === JSON.stringify(was) ? null : `Set on this panel; Origin's value was ${was === "" ? "automatic" : String(was)}`;
  };
  const metadata = useActiveDataset()?.data.metadata;
  // Editing any tick-format field gives Y2 a format of its own (it stops following Y).
  const why = (k: string) => (stat ? statAxisWhy(stat, current, k, draft.scale, turned) : scope && following(current) && (k === "from" || k === "to") ? `Follows panel ${following(current)}: its range is set by the link.` : scope ? panelAxisWhy(k, current, ctx) : onPage && (k === "scale" || k === "from" || k === "to" || k === "increment") ? PAGE_AXES : null);
  const set = <K extends keyof AxisDraft>(k: K, v: AxisDraft[K]) =>
    setDraft((d) => ({ ...d, [k]: v, ...(current === "y2" && editsY2Format(k, v) ? { inheritFmt: false } : {}) }));
  const text = (k: Exclude<keyof AxisDraft, "autoRange" | "reverse" | "equal" | "sameAsY" | "inheritFmt" | "oppLine" | "oppTicks" | "oppLabels" | "lineShow" | "minorDir" | "gridMinorDash" | "labelShow" | "labelBold" | "specials" | "titleShow" | "titleBold" | "titleItalic" | "topBold" | "topItalic" | "topOwn" | "topLog" | "breakRows" | "breakOne">, label: string, placeholder = "auto", presets?: SizePresetKind) => (
    <Row label={label} mark={mark(k)}>
      <AxisTextInput
        label={`${AXIS_NAMES[current]} ${label}`} value={draft[k]} placeholder={placeholder} disabled={!!why(k)} title={why(k) ?? undefined}
        presets={presets} onText={(v) => set(k, v as never)}
      />
    </Row>
  );
  const select = <K extends "scale" | "mode" | "numLook" | "ticks" | "gridLines" | "gridDash" | "topKind">(k: K, label: string, options: { value: AxisDraft[K]; label: string }[]) => (
    <Row label={label} mark={mark(k)}>
      <select
        className="qz-select"
        aria-label={`${AXIS_NAMES[current]} ${label}`}
        value={draft[k]}
        disabled={!!why(k)}
        title={why(k) ?? undefined}
        onChange={(e) => {
          const v = e.target.value as AxisDraft[K];
          set(k, v);
          if (k === "topKind" && v === "dspacing" && draft.topWavelength.trim() === "") set("topWavelength", CU_KALPHA);
        }}
      >
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </Row>
  );
  const pickScale = (v: string) =>
    setDraft((d) => (current === "y2" ? pickY2Scale(d, v, followingY2Draft()) : { ...d, sameAsY: false, scale: v as AxisDraft["scale"] }));
  const switchAxis = (next: AxisId) => {
    setDrafts((all) => (all[next] ? all : { ...all, [next]: fresh(next) }));
    setCurrent(next);
  };
  const inSession = useApplySession("edit axes");
  /** Write every edited axis; false (and nothing written) while a draft is invalid. */
  const apply = (): boolean => {
    if (errors.length) return false;
    if (scope) {
      const done = inSession(() => { const a = commitPanelAxes(scope.panel, drafts as PanelAxisDrafts, grid, applyTo, links); if (a.ok) commitPanelFrame(scope.panel, panelFrame); return a; });
      if (!done.ok) return false;
    } else inSession(() => { commitAxisDrafts(drafts); if (plain) commitPlotFrame(panelFrame); });
    // Show what was applied: each field reads back as a fresh popup would show it.
    setDrafts((all) => Object.fromEntries(Object.keys(all).map((a) => [a, fresh(a as AxisId)])));
    return true;
  };

  if (scope && !ctx) return <p className="qzk-analysis-input-issue warning" role="status">This panel is no longer on the page.</p>;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 360 }}>
      <div style={{ position: "sticky", top: 0, zIndex: 1, background: "var(--surface-1)", display: "flex", flexDirection: "column", gap: 6 }}>
      {ctx && <DialogSubject kind="Panel" name={`${ctx.index + 1}${ctx.sheet ? ` · “${ctx.sheet}”` : ""}${ctx.own ? " · has settings of its own" : ""}`} />}
      <SegmentedControl
        className="qz-seg-fit"
        aria-label="Axis"
        value={current}
        onChange={switchAxis}
        options={(hasY2 ? ["x", "y", "y2"] as const : ["x", "y"] as const).map((a) => ({ value: a, label: a === "y2" ? "Y2" : a.toUpperCase(), ariaLabel: a === "y2" ? "Y2" : a.toUpperCase() }))}
      />
      <PopupTabs tabs={SECTIONS} tab={section} onTab={setSection} label="Axis section" idPrefix="axis" labels={SECTION_NAMES} />
      </div>
      <div role="tabpanel" id="axis-panel" aria-labelledby={`axis-tab-${section}`} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      {!hasY2 && (
        <div className="qzk-helptext" style={{ color: "var(--text-faint)" }}>
          No Y2 axis yet: put a series on the right axis (Channels ▸ Y2) to edit it here.
        </div>
      )}
      <div className="qzk-helptext" style={{ color: "var(--text-faint)" }}>
        Every field here, the scale Type included, takes effect when you press Apply or OK. Cancel or Esc closes the dialog and keeps what you already applied.
      </div>
      {section === "labels" ? (
        <AxisLabelsTab axis={current} draft={draft} set={set} blocked={blocked} />
      ) : section === "lines" ? (
        <AxisLinesTab axis={current} draft={draft} set={set} rightTaken={rightTaken} frame={frame} blocked={blocked} />
      ) : (<>
      <h3 style={{ margin: "4px 0" }}>{AXIS_NAMES[current]} — scale</h3>
      <AxisTitleField value={draft.title} onChange={(v) => set("title", v)} axisName={AXIS_NAMES[current]} spansWhy={lookWhy} />
      <AxisTitleLook axis={current} name={AXIS_NAMES[current]} draft={draft} set={set} lookWhy={lookWhy} styleWhy={styleWhy} showWhy={scope ? (panelAxisWhy("titleShow", current, ctx)) : lookWhy} />
      <Row label="Type" mark={mark("scale")}>
        <select className="qz-select" aria-label={`${AXIS_NAMES[current]} Type`} disabled={!!why("scale")} title={why("scale") ?? undefined} value={draft.sameAsY ? "same" : draft.scale} onChange={(e) => pickScale(e.target.value)}>
          {(current === "y2" ? [{ value: "same", label: "Same as Y" }, ...SCALES] : SCALES).filter((o) => (!stat || LOG_SCALES.includes(o.value)) && (!scope || PANEL_SCALES.includes(o.value))).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </Row>
      {probNote && <span role="note" className="qzk-field-lbl" style={{ margin: 0 }}>{probNote}</span>}
      {draft.scale === "offsetRecip" && text("recipOffset", "Offset c", "e.g. 300: 1 / (y + c)")}
      {text("from", "From")}
      {text("to", "To")}
      <AxisAutoRange axis={current} name={AXIS_NAMES[current]} draft={draft} set={set} />
      {ctx && !ctx.inWindow && (current === "x" || current === "y") && <PanelLinkRow ctx={ctx} axis={current} draft={links[current] ?? { to: "", factor: "", offset: "" }} onChange={(d) => {
        setLinks((l) => ({ ...l, [current]: d }));
        const [lo, hi] = linkedRange(ctx, current, d); // the popup shows the range the panel will draw
        setDraft((x) => ({ ...x, from: String(Number(lo.toPrecision(12))), to: String(Number(hi.toPrecision(12))) }));
      }} />}
      <Row label="Reverse">
        <input
          type="checkbox"
          aria-label={`${AXIS_NAMES[current]} Reverse`}
          checked={draft.reverse}
          disabled={!!why("reverse")}
          title={why("reverse") ?? undefined}
          onChange={(e) => set("reverse", e.target.checked)}
        />
      </Row>
      {current === "y" && (
        <Row label="Equal aspect">
          <input
            type="checkbox"
            aria-label="Y Equal aspect"
            title={why("equal") ?? "One X unit as long as one Y unit (linear X and Y only; the axis with the smaller span is widened)"}
            checked={draft.equal}
            disabled={!!why("equal")}
            onChange={(e) => set("equal", e.target.checked)}
          />
        </Row>
      )}
      <AxisBreakTable axis={current} draft={draft} set={set} why={why("breakRows")} name={AXIS_NAMES[current]} />
      {ctx && (
        <Row label="Grid" mark={ctx.own?.showGrid !== undefined ? `Set on this panel; the page's grid is ${ctx.pageGrid ? "on" : "off"}` : null}>
          <input type="checkbox" aria-label="Panel grid" checked={grid} onChange={(e) => setGrid(e.target.checked)} />
        </Row>
      )}
      {(ctx || plain) && <PanelFrameRow draft={panelFrame} set={setFrame} what={ctx ? "panel" : "plot"} mark={(ctx ? ctx.own?.frame : currentPlotFrame()) ? `Set on this ${ctx ? "panel" : "plot"}` : null} />}
      {ctx && ctx.sharesX && current === "x" && <div className="qzk-helptext" role="note">{panelAxisWhy("title", "x", ctx)}</div>}
      {ctx && ctx.run.length > 1 && current === "x" && <div className="qzk-helptext" role="note">{`This X axis is drawn once for panels ${ctx.run.map((r) => r.index + 1).join(", ")}: a change of its range, scale or step applies to all of them.`}</div>}
      <h3 style={{ margin: "4px 0" }}>Ticks</h3>
      {text("increment", "Major increment")}
      {text("anchor", "Anchor ticks at", "off, e.g. 0.5")}
      {text("minor", "Minor ticks", "0")}
      {select("ticks", "Direction", TICKS)}
      {text("tickAt", "Tick positions", "auto, e.g. 0, 0.5, 1")}
      {draft.tickAt.trim() !== "" && text("tickLabels", "Tick labels", "numbers, e.g. low, mid, high (\\, = a comma)")}
      <h3 style={{ margin: "4px 0" }}>Tick labels</h3>
      {current === "y2" && (
        <Row label="Same format as Y">
          <input
            type="checkbox"
            aria-label="Y2 (right) axis Same format as Y"
            title="Y2 draws its tick labels the way Y does (ticking resets the tick format fields below to Y's)"
            checked={draft.inheritFmt}
            onChange={(e) => (e.target.checked ? setDraft((d) => followYFormat(d, followingY2Draft())) : set("inheritFmt", false))}
          />
        </Row>
      )}
      {select("mode", "Number format", tickModeOptions(MODES, current, metadata, draft.mode))}
      {draft.mode === "fixed" && select("numLook", "Decimal style", NUM_LOOKS)}
      {draft.mode === "fixed" && draft.numLook === "pattern" && text("pattern", "Pattern", "e.g. #,##0.00 or 0.0E+00")}
      {text("digits", "Digits", "2")}
      {text("divide", "Divide by", "1")}
      {text("prefix", "Label prefix", "none, e.g. $")}
      {text("suffix", "Label suffix", "none, e.g. K, %")}
      <div className="qzk-helptext">Prefix and suffix wrap each numeric tick label; tick text you type under Tick positions stays as written.</div>
      {text("size", "Label size (pt)", "auto", "font")}
      {text("rotate", "Rotation (°)", "0")}
      {text("titleSize", "Title size (pt)", "auto", "font")}
      <h3 style={{ margin: "4px 0" }}>Line &amp; grid</h3>
      {text("offset", "Offset (pt)", "0")}
      {text("cross", current === "x" ? "Cross Y at" : "Cross X at", "frame")}
      {select("gridLines", "Grid lines", GRID_LINES)}
      {draft.gridLines !== "plot" && draft.gridLines !== "none" && (
        <>
          <Row label="Grid color">
            <AxisColorField label={`${AXIS_NAMES[current]} Grid color`} value={draft.gridColor} onChange={(v) => set("gridColor", v)} />
          </Row>
          {select("gridDash", "Grid dash", DASHES)}
        </>
      )}
      {current === "x" && (
        <>
          <h3 style={{ margin: "4px 0" }}>Top axis</h3>
          {select("topKind", "Shows", TOP_KINDS)}
          {(draft.topKind === "reciprocal" || draft.topKind === "linear") && text("topFactor", "Factor", "1")}
          {draft.topKind === "expr" && text("topExpr", "f(x) =", "1240/x")}
          {draft.topKind === "linear" && text("topShift", "Shift", "0")}
          {draft.topKind === "dspacing" && text("topWavelength", "Wavelength (Å)", CU_KALPHA)}
          {draft.topKind !== "none" && text("topTitle", "Title", draft.topKind === "dspacing" ? "d (Å)" : "none")}
          {draft.topKind === "linear" && text("topFrom", "Range From", "from the factor")}
          {draft.topKind === "linear" && text("topTo", "Range To", "from the factor")}
          {draft.topKind !== "none" && <AxisTopOwn draft={draft} set={set} />}
          {draft.topKind !== "none" && text("topStep", "Tick step", "auto")}
          {draft.topKind !== "none" && text("topDigits", "Decimals", "auto")}
          {draft.topKind !== "none" && <Row label="Top axis color"><AxisColorField label="Top axis color" value={draft.topColor} onChange={(v) => set("topColor", v)} /></Row>}
          {draft.topKind !== "none" && <TopTitleLook draft={draft} set={set} why={lookWhy} />}
        </>
      )}
      </>)}
      </div>
      {errors.length > 0 && (
        <div role="alert" className="qzk-ds-meta qzk-msg" style={{ color: "var(--danger)" }}>
          {errors.join(" ")}
        </div>
      )}
      <div style={{ display: "flex", gap: 6, justifyContent: ctx ? "space-between" : "flex-end", marginTop: 4 }}>
        {ctx && (
          <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <select className="qz-select" aria-label="Apply to" value={applyTo} onChange={(e) => setApplyTo(e.target.value as ApplyTo)} title="The panels this Apply sets what you changed on">
              {APPLY_TO.map((o) => {
                const n = applyTargets(ctx, o.value).length;
                return <option key={o.value} value={o.value} disabled={o.value !== "panel" && n === 0}>{o.value === "panel" ? o.label : `${o.label} (${n + 1})`}</option>;
              })}
            </select>
            <button type="button" className="qz-btn qz-ghost" disabled={!ctx.all.some((p) => p.own)} title="Every panel of this plot back to what the import decoded" onClick={() => {
              inSession(() => resetAllPanelViews(ctx.key));
              setGrid(currentPanelGrid(ctx.key));
              setFrame(frameDraftOf(currentPanelFrame(ctx.key)));
              setLinks({ x: { to: "", factor: "", offset: "" }, y: { to: "", factor: "", offset: "" } });
              setDrafts((all) => Object.fromEntries(Object.keys(all).map((a) => [a, fresh(a as AxisId)])));
            }}>Reset all panels</button>
          </span>
        )}
        {ctx && (
          <button type="button" className="qz-btn qz-ghost" disabled={!ctx.own && !ctx.run.some((r) => r.key !== ctx.key && (r.own?.xLim || r.own?.xLog !== undefined || r.own?.xStep))} title="Every field of this panel back to what the import decoded" onClick={() => {
            inSession(() => resetPanelView(ctx.key, ctx.run.filter((r) => r.key !== ctx.key).map((r) => r.key)));
            setGrid(currentPanelGrid(ctx.key));
            setFrame(frameDraftOf(currentPanelFrame(ctx.key)));
              setLinks({ x: { to: "", factor: "", offset: "" }, y: { to: "", factor: "", offset: "" } });
            setDrafts((all) => Object.fromEntries(Object.keys(all).map((a) => [a, fresh(a as AxisId)])));
          }}>Reset this panel</button>
        )}
        <ApplyButtons onOk={() => { if (apply()) onClose(); }} onApply={apply} onCancel={onClose} disabled={errors.length > 0} />
      </div>
    </div>
  );
}
