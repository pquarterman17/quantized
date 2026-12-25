// The axis popup's title look: Show title, font, bold, italic, colour and angle of the axis title (X, Y, Y2), and the top X
// axis title's font. Draft keys: `lib/axisDialogModel.ts` (`titleShow` ...); screen `lib/uplotRichLabels.ts`; export
// `calc/figure_axis_titles.py`. A field that does nothing on this plot type is greyed out WITH the reason.

import { useEffect, useState, type ReactNode } from "react";

import type { AxisDraft } from "../../../lib/axisDialogModel";
import { fetchFigureFonts, type FigureFonts } from "../../../lib/api/figureRenderInfo";
import { defaultRot, TITLE_FAMILY } from "../../../lib/titleLook";
import type { AxisId } from "../../../store/figureDialogs";
import { fontNote, fontOptions } from "../../workshops/figurebuilder/TypographyPanel";
import AxisColorField from "./AxisColorField";

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="qzk-field-lbl" style={{ display: "grid", gridTemplateColumns: "130px 1fr", alignItems: "center", gap: 8 }}>
      <span>{label}</span>
      {children}
    </label>
  );
}

export function FontSelect({ name, value, onChange, disabled, title }: { name: string; value: string; onChange: (v: string) => void; disabled: boolean; title?: string }) {
  const [fonts, setFonts] = useState<FigureFonts | null>(null);
  useEffect(() => {
    let live = true;
    fetchFigureFonts().then((list) => live && setFonts(list), () => undefined); // offline: the picker keeps the current value
    return () => {
      live = false;
    };
  }, []);
  const options = fontOptions(fonts, value || undefined).filter((o) => o.value === "" || TITLE_FAMILY.test(o.value));
  options[0] = { value: "", label: "(as the graph)" };
  const note = fontNote(fonts, value || undefined);
  return (
    <>
      <Row label="Font">
        <select className="qz-select" aria-label={`${name} font`} value={value} disabled={disabled} title={title} onChange={(e) => onChange(e.target.value)}>
          {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </Row>
      {note && <div className="qzk-helptext" role="status">{note}</div>}
    </>
  );
}

interface Props {
  axis: AxisId;
  name: string;
  draft: AxisDraft;
  set: <K extends keyof AxisDraft>(k: K, v: AxisDraft[K]) => void;
  /** Why the look does not apply on this plot (null = it does), and why bold / italic do not. */
  lookWhy: string | null;
  styleWhy: string | null;
  /** The reason Show title is off, when it differs from the rest of the look (a panel of an imported page may show or hide its own title, nothing else). */
  showWhy?: string | null;
}

export default function AxisTitleLook({ axis, name, draft, set, lookWhy, styleWhy, showWhy = lookWhy }: Props) {
  const t = `${name} title`;
  const check = (k: "titleShow" | "titleBold" | "titleItalic", label: string, why: string | null) => (
    <Row label={label}>
      <input type="checkbox" aria-label={`${t} ${label}`} checked={draft[k]} disabled={!!why} title={why ?? undefined} onChange={(e) => set(k, e.target.checked)} />
    </Row>
  );
  return (
    <>
      {check("titleShow", "Show title", showWhy)}
      <FontSelect name={t} value={draft.titleFamily} onChange={(v) => set("titleFamily", v)} disabled={!!lookWhy} title={lookWhy ?? undefined} />
      {check("titleBold", "Bold", styleWhy)}
      {check("titleItalic", "Italic", styleWhy)}
      <Row label="Title color">
        <AxisColorField label={`${t} color`} value={draft.titleColor} disabled={!!lookWhy} onChange={(v) => set("titleColor", v)} />
      </Row>
      <Row label="Title angle (°)">
        <input className="qz-input qz-num" aria-label={`${t} angle`} value={draft.titleRotate} placeholder={String(defaultRot(axis))} disabled={!!lookWhy} title={lookWhy ?? "Degrees counter-clockwise: 0, 90, 270 or any angle."} onChange={(e) => set("titleRotate", e.target.value)} />
      </Row>
    </>
  );
}

/** The top X axis' title: font, bold, italic, colour and angle (blank colour = the axis' own, blank angle = flat). */
export function TopTitleLook({ draft, set, why }: { draft: AxisDraft; set: Props["set"]; why: string | null }) {
  return (
    <>
      <FontSelect name="Top axis title" value={draft.topFamily} onChange={(v) => set("topFamily", v)} disabled={!!why} title={why ?? undefined} />
      <Row label="Title bold / italic">
        <span style={{ display: "inline-flex", gap: 10 }}>
          <input type="checkbox" aria-label="Top axis title bold" checked={draft.topBold} disabled={!!why} title={why ?? undefined} onChange={(e) => set("topBold", e.target.checked)} />
          <input type="checkbox" aria-label="Top axis title italic" checked={draft.topItalic} disabled={!!why} title={why ?? undefined} onChange={(e) => set("topItalic", e.target.checked)} />
        </span>
      </Row>
      <Row label="Title color">
        <AxisColorField label="Top axis title color" value={draft.topTitleColor} disabled={!!why} onChange={(v) => set("topTitleColor", v)} />
      </Row>
      <Row label="Title angle (°)">
        <input className="qz-input qz-num" aria-label="Top axis title angle" value={draft.topTitleRotate} placeholder={String(defaultRot("top"))} disabled={!!why} title={why ?? "Degrees counter-clockwise: 0, 90, 270 or any angle."} onChange={(e) => set("topTitleRotate", e.target.value)} />
      </Row>
    </>
  );
}
