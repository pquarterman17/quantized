// The room a plot's title takes above it, as the title is really laid out: a long one wraps, a line break is kept, and a superscript makes its
// line taller. uPlot does not count the title in the height it is given, and its host cuts what stands out, so the plot gets the rest.
// Never more than half of the height there is: over that the text gets smaller (the panel titles' steps, `lib/panelTitles`), and last it ends
// in an ellipsis. The estimate `titleBandPx` serves until there is a title to measure.

import { textFontCss, titleBandPx } from "./textFontCss";
import type { AxisLabelStyle } from "./types";

const SCALES = [1, 0.9, 0.8, 0.7];
const MIN_PX = 8;
const PAD = 4; // `.u-title`'s own, below its last line

/** Lay the title out in at most `most` px: whole, then smaller, then shortened. Returns its height. `font`: the size the user set. */
export function fitTitle(el: HTMLElement, most: number, font?: AxisLabelStyle): number {
  const { fontSize = "", lineHeight = "" } = textFontCss(font);
  const style = el.style;
  Object.assign(style, { fontSize, lineHeight, display: "", overflow: "", webkitLineClamp: "" });
  const css = el.ownerDocument.defaultView!.getComputedStyle(el);
  const px = parseFloat(css.fontSize);
  let line = parseFloat(css.lineHeight) || px * 1.25;
  if (line < px * 1.2 && el.offsetHeight > line * 1.7 + PAD) style.lineHeight = `${(line = Math.ceil(px * 1.2))}px`; // lines under each other must not touch
  if (el.offsetHeight <= most) return el.offsetHeight;
  const at = (scale: number): number => {
    style.fontSize = `${px * scale}px`;
    style.lineHeight = `${line * scale}px`;
    return scale;
  };
  let scale = 1;
  for (const s of SCALES) {
    scale = at(Math.max(s, Math.min(1, MIN_PX / px)));
    if (el.offsetHeight <= most) return el.offsetHeight;
  }
  const lines = Math.floor((most - PAD) / (line * scale));
  if (lines < 1) at(Math.max(0, most - PAD) / line); // not one line of it: as large as fits
  Object.assign(style, { display: "-webkit-box", webkitBoxOrient: "vertical", overflow: "hidden", webkitLineClamp: String(Math.max(1, lines)) });
  return el.offsetHeight;
}

const seen = new WeakMap<Element, { el: Element; at: string; band: number }>(); // by host: the title measured last

/** The px the title of the plot in `host` takes, 0 without one. While the box stays as it is the room only grows: an aligned title starts
 *  where the plot does, which moves with the plot's height, and the two must come to rest. */
export function titleRoom(host: HTMLElement, title: string | undefined, font: AxisLabelStyle | undefined): number {
  if (!title?.trim()) return 0;
  const el = host.querySelector<HTMLElement>(".u-title"), was = seen.get(host);
  if (!el?.offsetHeight) return was?.band ?? titleBandPx(font);
  // the height with the room a legend above the plot took of it (`--qz-lg-room`): the title does not depend on the legend's
  const full = host.clientHeight + (parseFloat(getComputedStyle(host).getPropertyValue("--qz-lg-room")) || 0);
  const at = `${host.clientWidth},${el.offsetWidth},${full},${title}`;
  const now = fitTitle(el, full / 2, font);
  const band = was?.el === el && was.at === at ? Math.max(was.band, now) : now;
  seen.set(host, { el, at, band });
  return band;
}
