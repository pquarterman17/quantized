// An error bar over a bar of its own colour stays seen: the part of a whisker that lies on the bar is drawn in the contrast ink of that bar's
// fill when the plot's ink is nearly the fill (a white whisker on a white bar, a black one on a black bar). The part off the bar keeps the ink,
// and a bar whose fill is plainly different from the ink is drawn exactly as before. The export twin is `calc/figure_bar_whisker.py`; both read
// `tests/fixtures/wire/bar_whisker_ink.json`.
import { resolveToHex } from "./color";
import { parseColor, relativeLuminance } from "./contrastColor";

/** Below this contrast between the whisker's ink and the bar's face on the paper, the whisker is lost on the bar (a white bar at 0.75 on a dark
 *  page reads 1.5 against the dark theme's ink; the palette's lightest bars read 2.7 and are left alone). */
export const WHISKER_MIN_CONTRAST = 1.8;
export const WHISKER_DARK = "#000000";
export const WHISKER_LIGHT = "#ffffff";

type Rgb = [number, number, number];
const rgbOf = (c: string): Rgb | null => {
  const direct = parseColor(c);
  if (direct) return direct;
  const hex = resolveToHex(c); // a token value (oklch ...) the browser resolves; null where there is no canvas
  return hex ? parseColor(hex) : null;
};
const ratio = (a: Rgb, b: Rgb): number => {
  const [la, lb] = [relativeLuminance(a), relativeLuminance(b)];
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
};

/** The ink for the part of a whisker that lies on a bar: `face` at opacity `alpha` over `paper`, seen against `ink`. Null when the whisker's own
 *  ink reads on that bar (or a colour cannot be read): the whisker is then one stroke, as it always was. */
export function whiskerInsideInk(ink: string, face: string, alpha: number, paper: string): string | null {
  const [i, f, p] = [rgbOf(ink), rgbOf(face), rgbOf(paper)];
  if (!i || !f || !p || !Number.isFinite(alpha) || alpha <= 0) return null;
  const a = Math.min(1, alpha);
  const seen = f.map((v, k) => v * a + p[k]! * (1 - a)) as Rgb;
  if (ratio(i, seen) >= WHISKER_MIN_CONTRAST) return null;
  return ratio(seen, [0, 0, 0]) >= ratio(seen, [255, 255, 255]) ? WHISKER_DARK : WHISKER_LIGHT;
}
