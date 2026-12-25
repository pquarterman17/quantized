// The look of the significance brackets, stars and letters over a statistics plot (plan item 53, S27/P78/S25), opened by a double-click on
// one of them: font, size, bold, colour, line width, the gap between a bracket and what it spans, and the length of its end tips. One look
// for the whole plot type; Apply keeps the popup open, OK applies and closes, one undo step per session (`lib/sigLook`: saved on
// `statMarks.<mode>.sigLook`, read by the screen painter and the export through one wire object).

import { useEffect, useState, type ReactNode } from "react";

import { fetchFigureFonts, type FigureFonts } from "../../../lib/api/figureRenderInfo";
import { cleanSigLook, SIG_GAP_DEFAULT, SIG_TIP_DEFAULT, type SigLook } from "../../../lib/sigLook";
import { useApplySession } from "../../../lib/useApplySession";
import { setStatMarks } from "../../../store/statLevelOptions";
import { useApp } from "../../../store/useApp";
import { Select } from "../../primitives";
import { Checkbox } from "../../primitives/Checkbox";
import { fontNote, fontOptions } from "../../workshops/figurebuilder/TypographyPanel";
import ApplyButtons from "./ApplyButtons";
import { Num, rowStyle, Well } from "./StatBoxFields";
import { Button } from "../../primitives/ButtonSelect";

type Mode = "box" | "violin" | "strip" | "bar";

const merged = (look: SigLook, patch: Partial<Record<keyof SigLook, unknown>>): SigLook => {
  const out: Record<string, unknown> = { ...look, ...patch };
  for (const k of Object.keys(out)) if (out[k] === undefined || out[k] === false) delete out[k];
  return out as SigLook;
};

export default function StatSigDialog({ mode, onClose }: { mode: Mode; onClose: () => void }): ReactNode {
  const saved = useApp((s) => s.statMarks[mode]?.sigLook);
  const [draft, setDraft] = useState<SigLook>(() => cleanSigLook(saved) ?? {});
  const [fonts, setFonts] = useState<FigureFonts | null>(null);
  const inSession = useApplySession("significance marks look");
  useEffect(() => {
    let live = true;
    fetchFigureFonts().then((f) => live && setFonts(f), () => undefined); // offline: the list keeps "(plot's font)" and the current family
    return () => { live = false; };
  }, []);
  const set = (patch: Partial<Record<keyof SigLook, unknown>>): void => setDraft((d) => merged(d, patch));
  const apply = (): void => inSession(() => setStatMarks(mode, { sigLook: Object.keys(draft).length ? draft : undefined }, "significance marks look"));
  const note = fontNote(fonts, draft.family);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, minWidth: 420 }}>
      <div className="qzk-ds-meta">Brackets, stars and letters over the groups</div>
      <div style={rowStyle}>
        <span className="qzk-field-lbl" style={{ margin: 0, minWidth: 92 }}>Font</span>
        <Select
          aria-label="Marks font" style={{ maxWidth: 220 }} value={draft.family ?? ""}
          options={fontOptions(fonts, draft.family).map((o) => (o.value === "" ? { ...o, label: "(plot's font)" } : o))}
          onChange={(e) => set({ family: e.target.value || undefined })}
        />
      </div>
      {note && <div role="status" className="qzk-ds-meta qzk-msg">{note}</div>}
      <div style={rowStyle}>
        <span className="qzk-field-lbl" style={{ margin: 0, minWidth: 92 }}>Size</span>
        <Num label="Marks font size" value={draft.size} lo={1} hi={200} unit="pt" presets="font" placeholder="plot's" onSet={(v) => set({ size: v })} />
        <Checkbox checked={!!draft.bold} ariaLabel="Marks bold" onChange={(bold) => set({ bold })}>Bold</Checkbox>
        <span className="qzk-field-lbl" style={{ margin: 0 }}>Colour</span>
        <Well label="Marks colour" value={draft.color} fallback="#000000" onChange={(c) => set({ color: c })} />
      </div>
      <div style={rowStyle}>
        <span className="qzk-field-lbl" style={{ margin: 0, minWidth: 92 }}>Line width</span>
        <Num label="Bracket line width" value={draft.lineWidth} lo={0.1} hi={10} unit="pt" presets="line" placeholder="1" onSet={(v) => set({ lineWidth: v })} />
        <span className="qzk-field-lbl" style={{ margin: 0 }}>Tip length</span>
        <Num label="Bracket tip length" value={draft.tip} lo={0} hi={10} unit="%" placeholder={String(SIG_TIP_DEFAULT)} title="Length of a bracket's end tips, percent of the value axis, 0 to 10" onSet={(v) => set({ tip: v })} />
      </div>
      <div style={rowStyle}>
        <span className="qzk-field-lbl" style={{ margin: 0, minWidth: 92 }}>Gap</span>
        <Num label="Bracket gap" value={draft.gap} lo={0} hi={20} unit="%" placeholder={String(SIG_GAP_DEFAULT)} title="Space between a bracket or letter and what it marks, percent of the value axis, 0 to 20" onSet={(v) => set({ gap: v })} />
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", marginTop: 4 }}>
        <Button type="button" variant="ghost" size="sm" disabled={!Object.keys(draft).length} disabledReason={!Object.keys(draft).length && "The look is already the default."} onClick={() => setDraft({})}>Reset look</Button>
        <ApplyButtons onOk={() => { apply(); onClose(); }} onApply={apply} onCancel={onClose} />
      </div>
    </div>
  );
}
