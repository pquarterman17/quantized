// The note popup's text tab: the text (with the symbol palette the titles have), size in points, font family, bold, italic, colour, rotation.
import { useEffect, useState } from "react";

import { fetchFigureFonts, type FigureFonts } from "../../../../lib/api/figureRenderInfo";
import { Select } from "../../../primitives";
import { Checkbox } from "../../../primitives/Checkbox";
import RichLabelInput from "../../../primitives/RichLabelInput";
import { fontNote, fontOptions } from "../../../workshops/figurebuilder/TypographyPanel";
import ColorField from "../ColorField";
import { noteSpansWhy } from "../../../../lib/noteSpansWhy";
import { stripSpans } from "../../../../lib/richSpans";
import { useApp } from "../../../../store/useApp";
import RichSpanBar from "../RichSpanBar";
import type { NoteDraft } from "./noteDraft";

export type SetDraft = <K extends keyof NoteDraft>(key: K, value: NoteDraft[K]) => void;

export default function NoteTextTab({ draft, set }: { draft: NoteDraft; set: SetDraft }) {
  const [fonts, setFonts] = useState<FigureFonts | null>(null);
  useEffect(() => {
    let live = true;
    fetchFigureFonts().then((f) => live && setFonts(f), () => undefined); // offline: the list keeps "(plot's font)" and the current family
    return () => { live = false; };
  }, []);
  const note = fontNote(fonts, draft.family || undefined);
  const spansWhy = useApp((s) => noteSpansWhy(s));
  const row = { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" } as const;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div>
        <span className="qzk-field-lbl" id="note-text-lbl">Text</span>
        <RichLabelInput value={draft.text} placeholder="note text" labelledBy="note-text-lbl" onCommit={(v) => set("text", v)} live hint plainOf={stripSpans} extra={(wrap) => <RichSpanBar name="Note text" wrap={wrap} why={spansWhy} />} />
      </div>
      <div style={row}>
        <label className="qzk-field-lbl" style={{ margin: 0, minWidth: 96 }} htmlFor="note-size">Size (pt)</label>
        <input id="note-size" type="text" className="qz-input" style={{ width: 64 }} value={draft.sizePt} onChange={(e) => set("sizePt", e.target.value)} />
        <Checkbox checked={draft.bold} ariaLabel="Note bold" onChange={(v) => set("bold", v)}>Bold</Checkbox>
        <Checkbox checked={draft.italic} ariaLabel="Note italic" onChange={(v) => set("italic", v)}>Italic</Checkbox>
      </div>
      <div style={row}>
        <label className="qzk-field-lbl" style={{ margin: 0, minWidth: 96 }} htmlFor="note-family">Font</label>
        <Select
          id="note-family"
          aria-label="Note font"
          style={{ maxWidth: 220 }}
          options={fontOptions(fonts, draft.family || undefined).map((o) => (o.value === "" ? { ...o, label: "(plot's font)" } : o))}
          value={draft.family}
          onChange={(e) => set("family", e.target.value)}
        />
      </div>
      {note && <div role="status" className="qzk-ds-meta qzk-msg">{note}</div>}
      <ColorField label="Text colour" value={draft.color} onChange={(c) => set("color", c)} autoLabel="Plot's text colour" />
      <div style={row}>
        <label className="qzk-field-lbl" style={{ margin: 0, minWidth: 96 }} htmlFor="note-rot">Rotation (deg)</label>
        <input id="note-rot" type="text" className="qz-input" style={{ width: 64 }} value={draft.rot} onChange={(e) => set("rot", e.target.value)} />
        <span className="qzk-helptext">Counter-clockwise, about the point the note is placed by.</span>
      </div>
    </div>
  );
}
