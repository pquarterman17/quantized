// The span toolbar of a title field (plan item P47): colour, size, font and underline for the SELECTED part of the text. Each
// control wraps the selection in a tag of the app's little markup (`lib/richSpans.ts`); the field keeps the tags in its draft
// and the store keeps the plain text beside them. Greyed out WITH the reason on a plot that cannot draw them.

import { useEffect, useRef, useState } from "react";

import { fetchFigureFonts, type FigureFonts } from "../../../lib/api/figureRenderInfo";
import { wrapSpan } from "../../../lib/richSpansEdit";
import { TITLE_FAMILY } from "../../../lib/titleLook";
import { IconButton } from "../../primitives/IconButton";

const NO_COLOR = "#808080";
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
  // The browser's own `change` event comes once, when the picker closes. React's `onChange` is `input`: it comes for every shade
  // the pointer passes, and each one would wrap the text in another tag. The swatch goes back, so the same colour can be picked again.
  const swatch = useRef<HTMLInputElement>(null);
  const putRef = useRef(put);
  useEffect(() => {
    putRef.current = put;
  });
  useEffect(() => {
    const el = swatch.current;
    const done = () => {
      if (!el) return;
      putRef.current("color", el.value);
      el.value = NO_COLOR;
    };
    el?.addEventListener("change", done);
    return () => el?.removeEventListener("change", done);
  }, []);
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }} role="group" aria-label={`${name} text spans`}>
      <input ref={swatch} type="color" aria-label={`${name} selected text color`} title={tip ?? "Color of the selected text"} disabled={!!why} defaultValue={NO_COLOR} style={{ width: 24, height: 22, padding: 0 }} />
      <select className="qz-select" aria-label={`${name} selected text size`} title={tip ?? "Size of the selected text (pt)"} disabled={!!why} value="" style={{ width: 62 }} onChange={(e) => e.target.value && put("size", e.target.value)}>
        <option value="">Size</option>
        {SIZES.map((n) => <option key={n} value={n}>{n} pt</option>)}
      </select>
      <select className="qz-select" aria-label={`${name} selected text font`} title={tip ?? "Font of the selected text"} disabled={!!why} value="" style={{ width: 70 }} onChange={(e) => e.target.value && put("font", e.target.value)}>
        <option value="">Font</option>
        {(fonts?.families ?? []).filter((f) => TITLE_FAMILY.test(f)).map((f) => <option key={f} value={f}>{f}</option>)}
      </select>
      <IconButton label={`${name} underline selected text`} description={tip ?? "Underline the selected text"} disabled={!!why} onClick={() => put("u")} style={{ textDecoration: "underline" }}>U</IconButton>
    </span>
  );
}
