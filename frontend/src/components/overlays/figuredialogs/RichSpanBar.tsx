// The span toolbar of a title field (plan item P47): colour, size, font and underline for the SELECTED part of the text. Each
// control wraps the selection in a tag of the app's little markup (`lib/richSpans.ts`); the field keeps the tags in its draft
// and the store keeps the plain text beside them. Greyed out WITH the reason on a plot that cannot draw them.

import { useEffect, useState } from "react";

import { fetchFigureFonts, type FigureFonts } from "../../../lib/api/figureRenderInfo";
import { wrapSpan } from "../../../lib/richSpans";
import { TITLE_FAMILY } from "../../../lib/titleLook";

const SIZES = [8, 10, 12, 14, 16, 18, 20, 24];
type Wrap = (build: (v: string, start: number, end: number) => { value: string; cursor: number }) => void;

export default function RichSpanBar({ name, wrap, why }: { name: string; wrap: Wrap; why: string | null }) {
  const [fonts, setFonts] = useState<FigureFonts | null>(null);
  useEffect(() => {
    let live = true;
    fetchFigureFonts().then((list) => live && setFonts(list), () => undefined); // offline: no font list, the other spans still work
    return () => {
      live = false;
    };
  }, []);
  const tip = why ?? undefined;
  const put = (tag: "color" | "size" | "font" | "u", value?: string) => wrap((v, s, e) => wrapSpan(v, s, e, tag, value));
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }} role="group" aria-label={`${name} text spans`}>
      <input type="color" aria-label={`${name} selected text color`} title={tip ?? "Color of the selected text"} disabled={!!why} defaultValue="#808080" style={{ width: 24, height: 22, padding: 0 }} onChange={(e) => put("color", e.target.value)} />
      <select className="qz-select" aria-label={`${name} selected text size`} title={tip ?? "Size of the selected text (pt)"} disabled={!!why} value="" style={{ width: 62 }} onChange={(e) => e.target.value && put("size", e.target.value)}>
        <option value="">Size</option>
        {SIZES.map((n) => <option key={n} value={n}>{n} pt</option>)}
      </select>
      <select className="qz-select" aria-label={`${name} selected text font`} title={tip ?? "Font of the selected text"} disabled={!!why} value="" style={{ width: 70 }} onChange={(e) => e.target.value && put("font", e.target.value)}>
        <option value="">Font</option>
        {(fonts?.families ?? []).filter((f) => TITLE_FAMILY.test(f)).map((f) => <option key={f} value={f}>{f}</option>)}
      </select>
      <button type="button" className="qz-icon-btn" aria-label={`${name} underline selected text`} title={tip ?? "Underline the selected text"} disabled={!!why} onClick={() => put("u")} style={{ textDecoration: "underline" }}>U</button>
    </span>
  );
}
