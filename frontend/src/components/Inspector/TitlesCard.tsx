// Inspector control: a chart title + custom x/y axis labels for publication-ready
// figures. Blank reverts to the auto label derived from the data. Commits on
// blur / Enter (so typing isn't reformatted mid-edit); applied in uplotOpts.
// Labels support the rich-text micro-syntax (GOTO #5): `$...$` math regions
// with sub/superscript, Greek, italics — the Ω button opens the symbol
// palette and a live preview renders under the field while markup is present.
// Plan item 50: in "popup" mode only the plot title shows; the axis titles are
// the Axis popup's (`lib/objectEditorMode.ts`).

import { lazy, Suspense } from "react";

import { objectEditorIsPopup } from "../../lib/objectEditorMode";
import { useApp } from "../../store/useApp";
import Card from "../primitives/Card";
import RichLabelInput from "../primitives/RichLabelInput";
import { setAxisTitleText } from "../../store/axisTitleText";

const TitleFontRow = lazy(() => import("./TitleFontRow"));
const PlotTitleField = lazy(() => import("./PlotTitleField")); // the title field with the span toolbar

function LabelRow({
  label,
  name,
  placeholder,
  value,
  onCommit,
}: {
  label: string;
  /** The field's accessible name: the caption's words, made unique in the
   *  app ("Plot X label" -- the Figure Builder has an "X label" too). */
  name: string;
  placeholder: string;
  value: string;
  onCommit: (v: string) => void;
}) {
  return (
    <div style={{ display: "flex", alignItems: "flex-start", gap: 6, marginTop: 6 }}>
      <span className="qzk-field-lbl" style={{ margin: 0, width: 48, paddingTop: 4 }}>
        {label}
      </span>
      <RichLabelInput multiline={name === "Plot title"} value={value} name={name} placeholder={placeholder} onCommit={onCommit} />
    </div>
  );
}

export default function TitlesCard() {
  const plotTitle = useApp((s) => s.plotTitle);
  const xAxisLabel = useApp((s) => s.xAxisLabel);
  const yAxisLabel = useApp((s) => s.yAxisLabel);
  const y2AxisLabel = useApp((s) => s.y2AxisLabel);
  const y2Keys = useApp((s) => s.y2Keys);
  const setPlotTitle = useApp((s) => s.setPlotTitle);
  // Plan item 50: the axis titles live in the Axis popup; only the plot title stays.
  const popup = objectEditorIsPopup();

  return (
    <Card title="Titles & labels" defaultOpen={false}>
      <Suspense fallback={<LabelRow label="Title" name="Plot title" placeholder="(none)" value={plotTitle} onCommit={setPlotTitle} />}>
        <PlotTitleField />
      </Suspense>
      <Suspense fallback={null}><TitleFontRow /></Suspense>
      {!popup && <LabelRow label="X label" name="Plot X label" placeholder="auto" value={xAxisLabel} onCommit={(v) => setAxisTitleText("x", v)} />}
      {!popup && <LabelRow label="Y label" name="Plot Y label" placeholder="auto" value={yAxisLabel} onCommit={(v) => setAxisTitleText("y", v)} />}
      {!popup && y2Keys && y2Keys.length > 0 && (
        <LabelRow label="Y2 label" name="Plot Y2 label" placeholder="auto" value={y2AxisLabel} onCommit={(v) => setAxisTitleText("y2", v)} />
      )}
    </Card>
  );
}
