// A Y title that is longer than its own short panel borrows the room of the panels stacked above and below it that have no Y title
// of their own: Origin pages do this by hand (one "Spin asymmetry" text over a stack of six 50 px panels), and a title wrapped into
// four lines inside one panel was cut at the canvas' left edge. Panels beside each other with the SAME title share one title over
// their common height. The title is then drawn once, centred on the group, by the page's text layer (screen) / `fig.text` (export,
// `calc/figure_shared_title.py`); the members' own titles are not drawn. A title that fits its panel, and a panel with no free
// neighbour, are not touched (the per-axis fit of `axisTitleFit` / `figure_title_fit` still applies to them).
// Units are CSS px; the export converts inches at 96 per inch. Pinned by `tests/fixtures/wire/shared_title.json`.
import { GLYPH_EM, ellipsize } from "./panelBandScale";

export interface TitleCell {
  rect: { left: number; top: number; width: number; height: number };
  /** The panel's Y title ("" = none). */
  label: string;
  /** Its font size. */
  px: number;
  /** The measured average glyph width of the title, as a fraction of `px` (`titleEm`); absent = the `GLYPH_EM` estimate. */
  em?: number;
  /** An inset sits inside its parent: never a neighbour. */
  inset?: boolean;
}

export interface SharedTitle {
  /** The panel whose title this is. */
  owner: number;
  /** Every panel the title stands over, top to bottom. */
  members: number[];
  /** The panels whose own title is not drawn (the owner and the same-title neighbours). */
  drop: number[];
  /** The text as drawn (possibly shortened with an ellipsis) and its share of the title size. */
  text: string;
  /** The whole title, for a tooltip. */
  label: string;
  scale: number;
}

const SCALES = [1, 0.9, 0.8, 0.7];
const AIR = 8; // px kept clear at both ends of the room
const MIN_CHARS = 3;

const overlap = (a0: number, a1: number, b0: number, b1: number): number => Math.min(a1, b1) - Math.max(a0, b0);

/** Each cell's nearest neighbour below / above in its column (cells whose columns overlap and whose gap is under a tenth of the lower height: a stack). */
function neighbours(cells: readonly TitleCell[]): { below: number[]; above: number[] } {
  const below = cells.map(() => -1);
  const above = cells.map(() => -1);
  cells.forEach((a, i) => {
    if (a.inset) return;
    cells.forEach((b, j) => {
      if (i === j || b.inset) return;
      const gap = b.rect.top - (a.rect.top + a.rect.height);
      const near = gap >= -1 && gap <= 0.1 * Math.min(a.rect.height, b.rect.height);
      const same = overlap(a.rect.left, a.rect.left + a.rect.width, b.rect.left, b.rect.left + b.rect.width) > 0.5 * Math.min(a.rect.width, b.rect.width);
      if (near && same && (below[i] < 0 || b.rect.top < cells[below[i]].rect.top)) below[i] = j;
    });
  });
  below.forEach((j, i) => { if (j >= 0) above[j] = i; });
  return { below, above };
}

const lengthOf = (c: TitleCell): number => c.label.length * (c.em ?? GLYPH_EM) * c.px;

export function sharedYTitles(cells: readonly TitleCell[]): SharedTitle[] {
  const { below, above } = neighbours(cells);
  const taken = new Set<number>();
  const out: SharedTitle[] = [];
  cells.forEach((c, i) => {
    if (c.inset || !c.label || taken.has(i) || lengthOf(c) <= c.rect.height - AIR) return;
    const label = c.label;
    const chain = [i];
    const span = (): number => chain.reduce((n, j) => n + cells[j].rect.height, 0) + 0; // gaps are small: not counted
    const free = (j: number, wantSame: boolean): boolean =>
      j >= 0 && !taken.has(j) && !chain.includes(j) && (wantSame ? cells[j].label === label : !cells[j].label);
    // the neighbours with the very same title first (they share it), then free ones until the title fits
    for (let j = below[i]; free(j, true); j = below[j]) chain.push(j);
    for (let j = above[i]; free(j, true); j = above[j]) chain.unshift(j);
    let up = 0;
    let down = 0;
    while (span() - AIR < lengthOf(c)) {
      const lo = above[chain[0]];
      const hi = below[chain[chain.length - 1]];
      const wantDown = down <= up;
      if (wantDown && free(hi, false)) { chain.push(hi); down++; }
      else if (free(lo, false)) { chain.unshift(lo); up++; }
      else if (free(hi, false)) { chain.push(hi); down++; }
      else break;
    }
    if (chain.length < 2) return;
    chain.forEach((j) => taken.add(j));
    const room = span() - AIR;
    const scale = SCALES.find((s) => lengthOf(c) * s <= room) ?? SCALES[SCALES.length - 1];
    const chars = Math.floor(room / ((c.em ?? GLYPH_EM) * c.px * scale));
    const text = lengthOf(c) * scale <= room ? label : chars >= MIN_CHARS ? ellipsize(label, chars) : "";
    out.push({ owner: i, members: chain, drop: chain.filter((j) => cells[j].label === label), text, label, scale });
  });
  return out;
}
