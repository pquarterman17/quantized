// The Titles card's plot title field with the span toolbar (colour, size, font, underline of the selected part): lazy, the card
// shows the plain field until this loads. The field holds the title WITH its tags; `store/plotTitleText.ts` stores the plain
// text in `plotTitle` and the source beside it. Greyed out with the reason where the plot title is not drawn with runs.

import { richFor } from "../../lib/richSpans";
import { stripSpans } from "../../lib/richSpans";
import { lookOf } from "../../lib/titleLook";
import { titleLookWhy } from "../../lib/titleLookWhy";
import { setPlotTitleSource } from "../../store/plotTitleText";
import { useApp } from "../../store/useApp";
import RichSpanBar from "../overlays/figuredialogs/RichSpanBar";
import RichLabelInput from "../primitives/RichLabelInput";

export default function PlotTitleField() {
  const plotTitle = useApp((s) => s.plotTitle);
  const rich = useApp((s) => lookOf(s.titleFont).rich);
  const why = useApp((s) => titleLookWhy(s));
  return (
    <div style={{ display: "flex", alignItems: "flex-start", gap: 6, marginTop: 6 }}>
      <span className="qzk-field-lbl" style={{ margin: 0, width: 48, paddingTop: 4 }}>Title</span>
      <RichLabelInput
        value={richFor(rich, plotTitle) ?? plotTitle}
        name="Plot title"
        multiline
        placeholder="(none)"
        onCommit={setPlotTitleSource}
        plainOf={stripSpans}
        extra={(wrap) => <RichSpanBar name="Plot title" wrap={wrap} why={why} />}
      />
    </div>
  );
}
