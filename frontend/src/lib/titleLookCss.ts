// Title look as CSS and its portable form, for the lazy stages and the figure format. Split out of `titleLook.ts` to keep them out of the entry chunk.

import { cssFamily } from "./annotationFont";
import { lookOf, withLook } from "./titleLook";
import type { AxisLabelStyle, AxisLabelStyles } from "./types";

/** The plot title's look as CSS for the stages that draw it as an HTML element of their own (the statistics plot, the panel
 *  grid's figure title). Only what is set: the rest is undefined, which React leaves alone. `align` is for a grid or flex
 *  container (`justifyItems`) and for a text block (`textAlign`). */
export function titleLookCss(style: AxisLabelStyle | undefined): { fontFamily?: string; fontWeight?: string; color?: string; textAlign?: "left" | "right"; justifyItems?: "start" | "end"; transform?: string } {
  const look = lookOf(style);
  return {
    ...(look.family ? { fontFamily: `${cssFamily(look.family)}, inherit`, ...(style?.bold ? {} : { fontWeight: "400" }) } : {}),
    ...(look.color ? { color: look.color } : {}),
    ...(look.al ? { textAlign: look.al === "l" ? ("left" as const) : ("right" as const), justifyItems: look.al === "l" ? ("start" as const) : ("end" as const) } : {}),
    ...(look.dx || look.dy ? { transform: `translate(${look.dx ?? 0}px, ${look.dy ?? 0}px)` } : {}),
  };
}

/** `styles` as a copied Format or a template carries them: the look travels, "Show title" does not (whether a title is shown is
 *  a fact of THAT plot, set with its text, never part of a look to paste onto another). */
export function portableTitleStyles(styles: AxisLabelStyles): AxisLabelStyles {
  const out: AxisLabelStyles = {};
  for (const k of Object.keys(styles) as (keyof AxisLabelStyles)[]) {
    const s = withLook(structuredClone(styles[k]), { hide: undefined, rich: undefined }); // the span source belongs to that plot's text
    if (s) out[k] = s;
  }
  return out;
}

/** The bounding box of a `w` x `h` text turned `deg` degrees: what a rotated title takes of its band. */
export function turnedBox(w: number, h: number, deg: number): { w: number; h: number } {
  const r = (deg * Math.PI) / 180;
  const c = Math.abs(Math.cos(r));
  const s = Math.abs(Math.sin(r));
  return { w: w * c + h * s, h: w * s + h * c };
}
