// The plot title's look beside its size / bold / italic (Titles card, lazy): font family, colour, alignment (centre, left or
// right over the plot area) and the dragged offset's reset. Writes at once, one undo step per change, into the title font's
// look (`lib/titleLook.ts`) through `store/textFonts.ts`. The title stays flat: an angle is offered on the axis titles only.

import { lookOf, withLook, type TitleLook } from "../../lib/titleLook";
import { setTextFont } from "../../store/textFonts";
import { useApp } from "../../store/useApp";
import AxisColorField from "../overlays/figuredialogs/AxisColorField";
import { FontSelect } from "../overlays/figuredialogs/AxisTitleLook";
import { Button } from "../primitives/ButtonSelect";

export default function TitleLookRow() {
  const titleFont = useApp((s) => s.titleFont);
  const look = lookOf(titleFont);
  const put = (patch: { [K in keyof TitleLook]?: TitleLook[K] | undefined }) => setTextFont("title", { look: withLook(titleFont, patch)?.look });
  return (
    <div style={{ marginTop: 6, display: "flex", flexDirection: "column", gap: 4 }}>
      <FontSelect name="Plot title" value={look.family ?? ""} onChange={(v) => put({ family: v || undefined })} disabled={false} />
      <label className="qzk-field-lbl" style={{ display: "flex", alignItems: "center", gap: 6 }}>
        Title color
        <AxisColorField label="Plot title color" value={look.color ?? ""} onChange={(v) => put({ color: v || undefined })} />
      </label>
      <label className="qzk-field-lbl" style={{ display: "flex", alignItems: "center", gap: 6 }}>
        Title position
        <select className="qz-select" aria-label="Plot title position" value={look.al ?? "c"} onChange={(e) => put({ al: e.target.value === "c" ? undefined : (e.target.value as "l" | "r"), dx: undefined, dy: undefined })}>
          <option value="c">Centre</option>
          <option value="l">Left</option>
          <option value="r">Right</option>
        </select>
        <Button type="button" disabled={!look.dx && !look.dy} title={look.dx || look.dy ? "Back to the aligned position." : "Not dragged."} onClick={() => put({ dx: undefined, dy: undefined })}>Reset position</Button>
      </label>
      <div className="qzk-helptext">Drag the title with the pointer tool to place it freely.</div>
    </div>
  );
}
