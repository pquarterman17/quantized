// Stack curves (Origin's Stack Lines, plan item 55): lift every curve of the focused graph above the one before it, by the same step, by the
// smallest step that leaves no overlap, or by a list of steps; in data units or percent of the axis (decades on a log axis). Apply writes each
// curve's own Y offset (Plot details > Offset) -- the data never change -- and keeps the popup open, OK applies and closes, Cancel closes and
// keeps what was applied; the popup session is ONE undo step. The rule is lib/stackCurves.ts. Mounted in the lazy `FigureDialogs` host.

import { useMemo, useState } from "react";

import { offsetViewRefusal } from "../../../lib/curveOffsets";
import { channelSlots } from "../../../lib/measurementSlots";
import { effectiveChannels } from "../../../lib/plotdata";
import { curveRange, mergeBySlot, stackOffsets, parseSteps, type StackCurve, type StackMode, type StackUnit } from "../../../lib/stackCurves";
import { useApplySession } from "../../../lib/useApplySession";
import { useActiveDataset, useApp } from "../../../store/useApp";
import { SegmentedControl } from "../../primitives/SegmentedControl";
import ApplyButtons from "./ApplyButtons";

const MODES: { value: StackMode; label: string; ariaLabel: string }[] = [
  { value: "constant", label: "Same step", ariaLabel: "Same step between curves" },
  { value: "auto", label: "No overlap", ariaLabel: "Automatic step without overlap" },
  { value: "list", label: "List of steps", ariaLabel: "A list of steps" },
];
const UNITS: { value: StackUnit; label: string; ariaLabel: string }[] = [
  { value: "data", label: "Data units", ariaLabel: "Step in data units" },
  { value: "percent", label: "% of axis", ariaLabel: "Step in percent of the axis" },
];

export default function StackCurvesDialog({ onClose }: { onClose: () => void }) {
  const active = useActiveDataset();
  const view = useApp((s) => s);
  const [mode, setMode] = useState<StackMode>("auto");
  const [unit, setUnit] = useState<StackUnit>("data");
  const [step, setStep] = useState("1");
  const [list, setList] = useState("1, 2");
  const inSession = useApplySession("offset curves");

  const log = view.yScale === "log";
  const channels = useMemo(
    () =>
      active
        ? effectiveChannels(active.data, view.yKeys, view.xKey, active.channelRoles, view.seriesOrder).filter(
            (ch) => !view.hiddenChannels.includes(ch) && !view.y2Keys?.includes(ch),
          )
        : [],
    [active, view.yKeys, view.xKey, view.seriesOrder, view.hiddenChannels, view.y2Keys],
  );
  const curves = useMemo<StackCurve[]>(
    () =>
      channels.map((ch) => curveRange(active?.data.values ?? [], ch, view.seriesStyles[ch]?.yFactor ?? 1, log)),
    [channels, active, view.seriesStyles, log],
  );
  // The cross sections of one measurement are never offset from each other: one extent and one step per measurement (lib/measurementSlots.ts).
  const slots = useMemo(() => (active ? channelSlots(active.data, channels) : []), [active, channels]);
  const measures = useMemo(() => mergeBySlot(curves, slots), [curves, slots]);
  const steps = parseSteps(list);
  const stepNum = Number(step);
  const bad = mode === "constant" ? step.trim() === "" || !Number.isFinite(stepNum) : mode === "list" ? steps === null : false;
  const refusal =
    offsetViewRefusal(view) ??
    (view.yFmt.prob === "probit" || view.yFmt.prob === "logit" ? "A Probit or Logit axis is not linear: a step has no fixed size there." : null) ??
    (view.waterfall !== 0 || view.waterfallDx !== 0 ? "The waterfall is in charge: set its offsets to 0 to stack the curves with their own offsets." : null) ??
    (channels.length < 2 ? "Stacking needs two or more curves on the left Y axis." : null) ??
    (measures.length < 2 ? "These curves are all cross sections of one measurement, so there is nothing to offset." : null);
  const offsets = useMemo(
    () => (bad || refusal ? [] : stackOffsets(measures, { mode, unit, step: stepNum, steps: steps ?? [], log })),
    [bad, refusal, measures, mode, unit, stepNum, steps, log],
  );

  const write = () =>
    inSession(() => {
      channels.forEach((ch, i) => view.setSeriesStyle(ch, { yOffset: offsets[slots[i]] || undefined }));
    });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 360 }}>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <span className="qzk-field-lbl" style={{ margin: 0 }}>Step</span>
        <SegmentedControl<StackMode> options={MODES} aria-label="Stack mode" value={mode} onChange={setMode} />
      </div>
      {mode !== "auto" && (
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          {mode === "constant" ? (
            <input className="qz-input qz-num" aria-label="Step" style={{ width: 90 }} value={step} onChange={(e) => setStep(e.target.value)} />
          ) : (
            <input className="qz-input" aria-label="Steps" style={{ width: 200 }} value={list} onChange={(e) => setList(e.target.value)}
              title="One step per curve after the first, separated by commas; the last one repeats" />
          )}
          {log ? (
            <span className="qzk-ds-meta">decades</span>
          ) : (
            <SegmentedControl<StackUnit> options={UNITS} aria-label="Step unit" value={unit} onChange={setUnit} />
          )}
        </div>
      )}
      <div className="qzk-helptext" role="status">
        {refusal ?? (bad ? "Type a number (or numbers separated by commas)." : `${channels.length} curves${measures.length < channels.length ? ` in ${measures.length} measurements` : ""}: the first stays, each next sits above the one before it. Only the drawing moves; the data keep their values.`)}
      </div>
      <div style={{ display: "flex", gap: 6, justifyContent: "flex-end", marginTop: 4 }}>
        <ApplyButtons onOk={() => { write(); onClose(); }} onApply={write} onCancel={onClose} disabledReason={refusal ?? (bad && "Type a number (or numbers separated by commas).")} />
      </div>
    </div>
  );
}
