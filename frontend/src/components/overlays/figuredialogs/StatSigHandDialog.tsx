// One significance bracket placed by hand (plan item 53, S25), opened by a double-click on it: its text, font, size, colour, line width and
// the length of its end tips, and Delete. Apply keeps the popup open, OK applies and closes, one undo step per session. The record is
// `statMarks.<mode>.sigHand` (`lib/sigHand`); the screen painter and the export read the laid-out bracket (`statHandLayout`).

import { useEffect, useMemo, useState, type ReactNode } from "react";

import { fetchFigureFonts, type FigureFonts } from "../../../lib/api/figureRenderInfo";
import { cleanSigHand, handTextProblem, MAX_HAND_TEXT, type HandBracket } from "../../../lib/sigHand";
import { SIG_TIP_DEFAULT } from "../../../lib/sigLook";
import { useApplySession } from "../../../lib/useApplySession";
import { patchHandBracket, removeHandBracket, type HandMode } from "../../../store/sigHandActions";
import { useApp } from "../../../store/useApp";
import { Select } from "../../primitives";
import { Checkbox } from "../../primitives/Checkbox";
import { fontNote, fontOptions } from "../../workshops/figurebuilder/TypographyPanel";
import ApplyButtons from "./ApplyButtons";
import { Num, rowStyle, Well } from "./StatBoxFields";
import DialogSubject from "./DialogSubject";
import { Button } from "../../primitives/ButtonSelect";

type Draft = Pick<HandBracket, "text" | "family" | "size" | "bold" | "color" | "lineWidth" | "tip">;
const pick = (h: HandBracket): Draft => ({ text: h.text, family: h.family, size: h.size, bold: h.bold, color: h.color, lineWidth: h.lineWidth, tip: h.tip });

export default function StatSigHandDialog({ mode, id, onClose }: { mode: HandMode; id: string; onClose: () => void }): ReactNode {
  const raw = useApp((s) => s.statMarks[mode]?.sigHand); // the stored list itself: a derived object would be a new snapshot every read
  const saved = useMemo(() => cleanSigHand(raw).find((h) => h.id === id), [raw, id]);
  const [draft, setDraft] = useState<Draft | null>(() => (saved ? pick(saved) : null));
  const [fonts, setFonts] = useState<FigureFonts | null>(null);
  const inSession = useApplySession("significance bracket");
  useEffect(() => {
    let live = true;
    fetchFigureFonts().then((f) => live && setFonts(f), () => undefined); // offline: the list keeps "(plot's font)" and the current family
    return () => { live = false; };
  }, []);
  if (!draft || !saved) return <div className="qzk-ds-meta">This bracket is gone.</div>;
  const set = (patch: Partial<Draft>): void => setDraft((d) => ({ ...(d as Draft), ...patch }));
  const problem = handTextProblem(draft.text);
  const apply = (): boolean => {
    if (problem) return false;
    inSession(() => patchHandBracket(mode, id, { text: draft.text, family: draft.family, size: draft.size, bold: draft.bold, color: draft.color, lineWidth: draft.lineWidth, tip: draft.tip }));
    return true;
  };
  const note = fontNote(fonts, draft.family);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 420 }}>
      <DialogSubject kind="Bracket" name={`${saved.a} – ${saved.b}`} />
      <div style={rowStyle}>
        <span className="qzk-field-lbl" style={{ margin: 0, minWidth: 92 }}>Text</span>
        <input aria-label="Bracket text" className="qz-input" maxLength={MAX_HAND_TEXT} value={draft.text} style={{ width: 200 }} onChange={(e) => set({ text: e.target.value })} />
      </div>
      {problem && <div role="status" className="qzk-ds-meta qzk-msg">{problem}</div>}
      <div style={rowStyle}>
        <span className="qzk-field-lbl" style={{ margin: 0, minWidth: 92 }}>Font</span>
        <Select
          aria-label="Bracket font" style={{ maxWidth: 220 }} value={draft.family ?? ""}
          options={fontOptions(fonts, draft.family).map((o) => (o.value === "" ? { ...o, label: "(marks' font)" } : o))}
          onChange={(e) => set({ family: e.target.value || undefined })}
        />
      </div>
      {note && <div role="status" className="qzk-ds-meta qzk-msg">{note}</div>}
      <div style={rowStyle}>
        <span className="qzk-field-lbl" style={{ margin: 0, minWidth: 92 }}>Size</span>
        <Num label="Bracket font size" value={draft.size} lo={1} hi={200} unit="pt" presets="font" placeholder="marks'" onSet={(v) => set({ size: v })} />
        <Checkbox checked={!!draft.bold} ariaLabel="Bracket bold" onChange={(bold) => set({ bold: bold || undefined })}>Bold</Checkbox>
        <span className="qzk-field-lbl" style={{ margin: 0 }}>Colour</span>
        <Well label="Bracket colour" value={draft.color} fallback="#000000" onChange={(c) => set({ color: c })} />
      </div>
      <div style={rowStyle}>
        <span className="qzk-field-lbl" style={{ margin: 0, minWidth: 92 }}>Line width</span>
        <Num label="Bracket line width" value={draft.lineWidth} lo={0.1} hi={10} unit="pt" presets="line" placeholder="1" onSet={(v) => set({ lineWidth: v })} />
        <span className="qzk-field-lbl" style={{ margin: 0 }}>Tip length</span>
        <Num label="Bracket tip length" value={draft.tip} lo={0} hi={10} unit="%" placeholder={String(SIG_TIP_DEFAULT)} title="Length of the bracket's end tips, percent of the value axis, 0 to 10" onSet={(v) => set({ tip: v })} />
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 4 }}>
        <Button type="button" variant="ghost" size="sm" onClick={() => { inSession(() => removeHandBracket(mode, id)); onClose(); }}>Delete bracket</Button>
        <ApplyButtons onOk={() => { if (apply()) onClose(); }} onApply={() => void apply()} onCancel={onClose} />
      </div>
    </div>
  );
}
