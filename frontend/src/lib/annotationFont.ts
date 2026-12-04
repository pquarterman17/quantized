// The font of an annotation (a note): the plot's base CSS font with the note's own size, family, bold and italic. A leaf
// module (no imports but a type) split out of lib/annotationGeometry.ts, which re-exports every name, so that the note
// layout, the note drawing and the note popup read ONE definition of what a note's font is.
import type { RichFont } from "./richtextCanvas";
import type { Annotation } from "./types";

/** The leading `<n>px` in a CSS font shorthand (uplotOpts always builds one,
 *  e.g. `"11px monospace"`), or 11 when it can't be parsed — used to estimate
 *  a label's line height for the vertical clamp (no canvas access
 *  needed, so it stays plain math). Exported for the pointer-mode edit
 *  plugin's own line-height math (annotationLayout). */
export function fontPx(font: string): number {
  const m = /(\d+(?:\.\d+)?)px/.exec(font);
  return m ? parseFloat(m[1]) : 11;
}

/** The family list after the leading `<n>px` in a CSS font shorthand — the
 *  counterpart to `fontPx` above. Used to build a `RichFont` (px + family)
 *  for the shared rich-text canvas renderer (richtextCanvas.ts) without
 *  widening `annotationPlugin`'s plain-CSS-string `font` parameter — MAIN
 *  #25 reuses the GOTO #5 renderer for annotation text exactly as-is. */
export function fontFamily(font: string): string {
  const m = /\d+(?:\.\d+)?px\s+(.+)$/.exec(font);
  return m ? m[1] : font;
}

type NoteFontLook = Pick<NonNullable<Annotation["look"]>, "family" | "b" | "i">;

/** A chosen family as CSS font-family entries: the name, quoted (quote and backslash characters taken out), and behind it a
 *  family of the same class, so that a serif or fixed-width font the browser lacks (the export's own "DejaVu Serif") is not
 *  drawn without serifs. A sans-serif name has none: the plot's own font follows it. */
export const cssFamily = (name: string): string => {
  const kind = /mono|courier|consol/i.test(name) ? ", monospace" : /sans/i.test(name) ? "" : /serif|times|georgia|garamond|cambria|palatino|roman|stix/i.test(name) ? ", serif" : "";
  return `"${name.replace(/["\\]/g, "")}"${kind}`;
};

/** Per-annotation font override: `size` (px) replaces the base font's
 *  leading `<n>px`, keeping the family — absent/zero and no `look` returns `baseFont`
 *  unchanged (today's behaviour for every annotation with no `size`). A note's own `look` adds its
 *  italic and bold in front and its family before the plot's own (so a family that is not installed falls back to it). */
export function annotationFont(baseFont: string, size?: number, look?: NoteFontLook): string {
  const sized = size ? baseFont.replace(/\d+(?:\.\d+)?px/, `${size}px`) : baseFont;
  if (!look?.family && !look?.b && !look?.i) return sized;
  const styled = `${look.i ? "italic " : ""}${look.b ? "bold " : ""}${sized}`;
  return look.family ? styled.replace(/(\d+(?:\.\d+)?px)\s+(.*)$/, (_m, px: string, rest: string) => `${px} ${cssFamily(look.family!)}, ${rest}`) : styled;
}

/** The RichFont (px + family) for one annotation's font override — the SAME
 *  px `annotationFont` resolves (baseFont's leading `<n>px`, or `a.size`
 *  when set) paired with the plain-text family from `baseFont` (and the note's own family, bold and italic).
 *  Both the hit-test width measurement (`annotationLayout`) and the rich draw pass
 *  build their font from this ONE function, so a resized rich annotation's
 *  hit box always matches what's actually drawn (MAIN #25). */
export function annotationRichFont(baseFont: string, size?: number, look?: NoteFontLook): RichFont {
  const family = look?.family ? `${cssFamily(look.family)}, ${fontFamily(baseFont)}` : fontFamily(baseFont);
  return {
    px: fontPx(annotationFont(baseFont, size)),
    family,
    ...(look?.b ? { weight: "bold" } : {}),
    ...(look?.i ? { italic: true } : {}),
  };
}
