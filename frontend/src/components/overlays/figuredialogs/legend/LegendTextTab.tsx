// The Legend popup's text tab: font family, size, bold, italic and colour of the entries and the title.
import { useEffect, useState } from "react";

import { fetchFigureFonts, type FigureFonts } from "../../../../lib/api/figureRenderInfo";
import { Select } from "../../../primitives";
import { fontNote, fontOptions } from "../../../workshops/figurebuilder/TypographyPanel";
import ColorField from "../ColorField";
import FontFields from "../FontFields";
import type { LegendDraft } from "./legendDraft";
import type { SetLegend } from "./LegendBoxTab";

export default function LegendTextTab({ draft, set, extra = false }: { draft: LegendDraft; set: SetLegend; /** A legend after the first: size, bold and italic are the first legend's. */ extra?: boolean }) {
  const [fonts, setFonts] = useState<FigureFonts | null>(null);
  useEffect(() => {
    let live = true;
    fetchFigureFonts().then((f) => live && setFonts(f), () => undefined); // offline: the list keeps "(plot's font)" and the current family
    return () => { live = false; };
  }, []);
  const note = fontNote(fonts, draft.family || undefined);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {extra ? <div className="qzk-helptext">Size, bold and italic follow the first legend.</div> : <FontFields name="Legend" font={draft.font} onChange={(patch) => set("font", { ...draft.font, ...patch })} />}
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <label className="qzk-field-lbl" style={{ margin: 0, minWidth: 96 }} htmlFor="legend-family">Font</label>
        <Select
          id="legend-family"
          aria-label="Legend font"
          style={{ maxWidth: 220 }}
          options={fontOptions(fonts, draft.family || undefined).map((o) => (o.value === "" ? { ...o, label: "(plot's font)" } : o))}
          value={draft.family}
          onChange={(e) => set("family", e.target.value)}
        />
      </div>
      {note && <div role="status" className="qzk-ds-meta qzk-msg">{note}</div>}
      <ColorField label="Text colour" value={draft.color} onChange={(c) => set("color", c)} autoLabel="Plot's text colour" />
    </div>
  );
}
