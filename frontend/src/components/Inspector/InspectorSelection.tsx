// UX-A: the top of the Inspector on the Plot tab — names what is selected
// (a curve, an axis, the legend, an annotation or a shape) in a polite live
// region, lets a keyboard user pick any plot object from a list (the canvas
// click is mouse-only), and shows the selection's own controls when they are
// not a whole card: the legend's, or an axis' key fields (AxisQuickFields).
// A curve, axis, annotation or shape also opens its card further down and
// scrolls to it (Inspector.tsx); the cards keep their order.
//
// Its full popup is one button away (Format curve…, Format axis…). While
// `objectEditorMode` is "popup" that button is all a curve, axis or legend shows.

import { useMemo } from "react";

import { objectEditorIsPopup } from "../../lib/objectEditorMode";
import { effectiveChannels } from "../../lib/plotdata";
import type { Dataset } from "../../lib/types";
import { selectionKey, usePlotSelection } from "../../store/plotSelection";
import { clearAllSelection, parseSelectionKey, selectPlotObject } from "../../store/plotSelectionHooks";
import { openFigureDialog, type FigureDialog } from "../../store/figureDialogs";
import { useEffectiveComposition } from "../Stage/useEffectiveComposition";
import { useApp } from "../../store/useApp";
import { IconButton } from "../primitives/IconButton";
import { Select } from "../primitives";
import AxisQuickFields, { AXIS_NAMES } from "./AxisQuickFields";
import LegendControls from "./LegendControls";
import "./inspectorSelection.css";
import { Button } from "../primitives/ButtonSelect";
import { shapeNoun } from "../../lib/shapeNoun";
import Icon from "../primitives/Icon";
import { CLOSE } from "../../lib/glyphPaths";

/** The `<select>` value standing for an annotation / shape selection. */
const OBJECT = "object";

export default function InspectorSelection({ active }: { active: Dataset }) {
  const popup = objectEditorIsPopup();
  const sel = usePlotSelection((s) => s.sel);
  const onCanvas = usePlotSelection((s) => s.onCanvas);
  const annotation = useApp((s) => s.annotations.find((a) => a.id === s.selectedAnnotationId));
  const shape = useApp((s) => s.shapes.find((x) => x.id === s.selectedShapeId));
  const hasY2 = useApp((s) => (s.y2Keys?.length ?? 0) > 0);
  const showLegend = useApp((s) => s.showLegend);
  const xKey = useApp((s) => s.xKey);
  const yKeys = useApp((s) => s.yKeys);
  const seriesOrder = useApp((s) => s.seriesOrder);
  const { data, channelRoles } = active;
  // An axis-break plot has no on-plot selection, but its curves are still plot objects (Use row states, colours).
  const onBreak = useEffectiveComposition(active)?.kind === "break";
  const channels = useMemo(
    () => effectiveChannels(data, yKeys, xKey, channelRoles, seriesOrder),
    [data, channelRoles, yKeys, xKey, seriesOrder],
  );
  const curveName = (c: number) => `Curve: ${data.labels[c] ?? `channel ${c + 1}`}`;

  const objectName = annotation
    ? `Annotation “${annotation.text || "(empty)"}”`
    : shape
      ? `Shape (${shapeNoun(shape.kind)})`
      : null;
  const name =
    objectName ??
    (sel?.kind === "series" ? curveName(sel.channel) : sel?.kind === "axis" ? AXIS_NAMES[sel.axis] : sel ? "Legend" : null);

  // Only what this view can select: a polar / statistics / multi-panel view
  // has no on-plot selection, so its picker lists no plot objects.
  const options = [
    { value: "", label: "Nothing selected" },
    ...(objectName ? [{ value: OBJECT, label: objectName }] : []),
    ...(onCanvas || onBreak ? channels.map((c) => ({ value: `series:${c}`, label: curveName(c) })) : []),
    ...(onCanvas
      ? [
          { value: "axis:x", label: AXIS_NAMES.x },
          { value: "axis:y", label: AXIS_NAMES.y },
          ...(hasY2 ? [{ value: "axis:y2", label: AXIS_NAMES.y2 }] : []),
          ...(showLegend || sel?.kind === "legend" ? [{ value: "legend", label: "Legend" }] : []),
        ]
      : []),
  ];
  const value = objectName ? OBJECT : selectionKey(sel);
  const [formatLabel, popupOf]: [string, FigureDialog] = annotation
    ? ["Format text…", { kind: "note", id: annotation.id }]
    : shape
      ? ["Format shape…", { kind: "shape", id: shape.id }]
      : sel?.kind === "series"
        ? ["Format curve…", { kind: "plotDetails", channel: sel.channel }]
        : sel?.kind === "axis"
          ? ["Format axis…", { kind: "axis", axis: sel.axis }]
          : ["Format legend…", sel && { kind: "legend" }];

  // Short empty-state line; the full sentence is its tooltip.
  const hintShort = onCanvas ? (popup ? "Click a curve, axis or legend, then Format…" : "Click a curve, axis or legend.") : "Nothing to select in this view.";
  const hintLong = onCanvas
    ? popup
      ? "Click a curve, axis or legend on the graph (Pointer tool), then Format… (or double-click it)."
      : "Click a curve, axis or legend on the graph (Pointer tool) to edit it here."
    : "This view has no on-plot selection; its settings are in the cards below.";

  return (
    <section className="qzk-inspector-selection" aria-label="Selection" data-selected={name ? value : undefined}>
      <div className="qzk-sel-head">
        <span className="qzk-field-lbl">Selected</span>
        <strong className="qzk-sel-name" role="status" aria-live="polite" title={name ?? undefined}>
          {name ?? "Nothing"}
        </strong>
        {name && (
          <IconButton label="Clear selection" description="Clear selection (Esc)" onClick={clearAllSelection}>
            <Icon d={CLOSE} />
          </IconButton>
        )}
      </div>
      <Select
        aria-label="Select plot object"
        options={options}
        value={value}
        onChange={(e) => {
          if (e.target.value === OBJECT) return;
          const next = parseSelectionKey(e.target.value);
          if (next) selectPlotObject(next);
          else clearAllSelection();
        }}
      />
      {!name && (
        <p className="qzk-ds-meta qzk-sel-hint" title={hintLong}>
          {hintShort}
        </p>
      )}
      {!popup && sel?.kind === "legend" && !objectName && (
        <div className="qzk-sel-fields">
          <LegendControls />
        </div>
      )}
      {!popup && sel?.kind === "axis" && !objectName && <AxisQuickFields key={sel.axis} axis={sel.axis} />}
      {popupOf && (
        <Button type="button" title={`All settings of ${name} (or double-click it on the graph)`} onClick={() => openFigureDialog(popupOf)}>
          {formatLabel}
        </Button>
      )}
    </section>
  );
}
