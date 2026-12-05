// The note popup's frame tab: none, line, or line and fill, with the line's colour and width, the padding, the background colour and opacity.
import SizeCombo from "../../../primitives/SizeCombo";
import { Select } from "../../../primitives";
import ColorField from "../ColorField";
import type { FrameKind, NoteDraft } from "./noteDraft";
import type { SetDraft } from "./NoteTextTab";

const KINDS: { value: FrameKind; label: string }[] = [
  { value: "none", label: "None" },
  { value: "line", label: "Line" },
  { value: "fill", label: "Line and fill" },
];

export default function NoteFrameTab({ draft, set }: { draft: NoteDraft; set: SetDraft }) {
  const off = draft.frame === "none";
  const row = { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" } as const;
  const lbl = { margin: 0, minWidth: 96 } as const;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={row}>
        <label className="qzk-field-lbl" style={lbl} htmlFor="note-frame">Frame</label>
        <Select id="note-frame" aria-label="Note frame" options={KINDS} value={draft.frame} onChange={(e) => set("frame", e.target.value as FrameKind)} />
      </div>
      <fieldset disabled={off} style={{ border: 0, padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 10, opacity: off ? 0.5 : 1 }}>
        <ColorField label="Line colour" value={draft.frameColor} onChange={(c) => set("frameColor", c)} autoLabel="Plot's text colour" />
        <div style={row}>
          <label className="qzk-field-lbl" style={lbl} htmlFor="note-bw">Line width (pt)</label>
          <SizeCombo presets="line" label="Line width" onPick={(v) => set("widthPt", v)}><input id="note-bw" type="text" className="qz-input" style={{ width: 64 }} value={draft.widthPt} onChange={(e) => set("widthPt", e.target.value)} /></SizeCombo>
          <span className="qzk-helptext">0 draws no line.</span>
        </div>
        <div style={row}>
          <label className="qzk-field-lbl" style={lbl} htmlFor="note-pad">Padding (pt)</label>
          <SizeCombo presets="gap" label="Padding" onPick={(v) => set("padPt", v)}><input id="note-pad" type="text" className="qz-input" style={{ width: 64 }} value={draft.padPt} onChange={(e) => set("padPt", e.target.value)} /></SizeCombo>
        </div>
        <fieldset disabled={draft.frame !== "fill"} style={{ border: 0, padding: 0, margin: 0, display: "flex", flexDirection: "column", gap: 10, opacity: draft.frame === "fill" ? 1 : 0.6 }}>
          <ColorField label="Background" value={draft.bg} onChange={(c) => set("bg", c)} autoLabel="Plot's background" />
        </fieldset>
        <div style={row}>
          <label className="qzk-field-lbl" style={lbl} htmlFor="note-op">Opacity (%)</label>
          <input id="note-op" type="text" className="qz-input" style={{ width: 64 }} value={draft.opacity} onChange={(e) => set("opacity", e.target.value)} />
          <span className="qzk-helptext">Scales the line and the background together.</span>
        </div>
      </fieldset>
    </div>
  );
}
