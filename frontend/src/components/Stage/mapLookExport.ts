// The map look (`lib/mapLook.ts`) as the /api/export/map-figure body: the colormap name (reversed the way matplotlib spells
// it), the user's own stops, the colours under / over the range and for missing cells, the centre value and the colour
// bar's settings. The canvas reads the same look (`mapRender`, `mapColorbarLook`), so the figure draws what the screen does;
// `tests/fixtures/wire/map_look.json` pins both ends. A map with no look sends nothing extra: its body is unchanged.

import type { ColormapName, RGB } from "../../lib/colormap";
import { MORE_PALETTES } from "../../lib/colormapMore";
import { type MapLook, MPL_CMAP, mplName, resolveBar } from "../../lib/mapLook";
import type { ResolvedContours } from "../../lib/mapLookContour";
import { barLabel } from "./mapColorbarLook";
import type { MapFigureSpec } from "../../lib/api/mapFigure";
import { stepBandsOf } from "../../lib/mapPageView";

const hex = ([r, g, b]: RGB) => `#${[r, g, b].map((c) => c.toString(16).padStart(2, "0")).join("")}`;

type Wire = Pick<MapFigureSpec, "cmap" | "look">;

/** Whether the look gives cells beyond an end their own colour (the export then must not clamp z on that side). */
export const lookEnds = (look: MapLook | undefined): { under: boolean; over: boolean } => ({ under: look?.palette?.under !== undefined, over: look?.palette?.over !== undefined });

/** The body fields for `colormap` + `look`: `pageStops` is an imported page's own list, drawn while the default is chosen
 *  (the body's `page.palette`), so only a reversed one needs stops of its own. `logZ`: z goes out as log10, so does the centre. */
export function lookBody(colormap: ColormapName, pageStops: readonly RGB[] | null, logZ: boolean, look: MapLook | undefined, contours?: ResolvedContours | null): Wire {
  const p = look?.palette;
  const name = p?.name;
  const own = p?.stops;
  const pageActive = !own && !name && pageStops !== null && colormap === "viridis";
  const out: NonNullable<Wire["look"]> = {};
  let cmap: string;
  if (own) {
    out.stops = (p?.reverse ? own.map((s) => ({ at: 1 - s.at, color: s.color })).reverse() : own).map((s) => ({ at: s.at, color: s.color }));
    cmap = MPL_CMAP[colormap];
  } else if (pageActive && p?.reverse && !stepBandsOf(pageStops as readonly RGB[])) {
    const list = [...(pageStops as readonly RGB[])].reverse();
    out.stops = list.map((c, i) => ({ at: list.length === 1 ? 0 : i / (list.length - 1), color: hex(c) }));
    cmap = MPL_CMAP[colormap];
  } else if (name && MORE_PALETTES[name]) {
    // the canvas's own sampled stops, so the figure's ramp is the screen's (a name would be matplotlib's slightly different table)
    const list = p?.reverse ? [...MORE_PALETTES[name]].reverse() : MORE_PALETTES[name];
    out.stops = list.map((c, i) => ({ at: i / (list.length - 1), color: hex(c) }));
    cmap = MPL_CMAP[colormap];
  } else {
    cmap = mplName(name ?? colormap, p?.reverse === true);
  }
  if (p?.under) out.under = p.under;
  if (p?.over) out.over = p.over;
  if (p?.bad) out.bad = p.bad;
  if (p?.centre !== undefined) out.centre = logZ ? Math.log10(p.centre) : p.centre;
  const bar = resolveBar(look?.bar);
  if (bar) {
    out.bar = {
      show: bar.show, side: bar.side, width: bar.width, length: bar.length,
      ...(bar.title !== null ? { title: bar.title } : {}),
      ...(bar.step !== null ? { step: bar.step } : {}),
      ...(bar.digits !== null ? { digits: bar.digits } : {}),
      ...(bar.format !== null ? { format: bar.format } : {}),
      ...(bar.size !== null ? { size_pt: Math.round(bar.size * 75) / 100 } : {}),
      bold: bar.bold, italic: bar.italic,
    };
  }
  if (contours && contours.kind !== "heat") {
    const lg = (v: number) => (logZ ? Math.log10(v) : v); // z goes out as log10 under a log colour scale, so do the levels
    out.contour = {
      kind: contours.kind, levels: contours.levels.map(lg), tiers: contours.tiers, palette: contours.palette, width: contours.width, alpha: contours.alpha,
      ...(contours.colour ? { colour: contours.colour } : {}),
      ...(contours.dashes.some(Boolean) ? { dashes: contours.dashes } : {}),
      // the filled kinds: the band edges, and the ticks of the banded colour bar (texts by the bar's own number format)
      ...(contours.fill ? { fill_levels: contours.fill.map(lg), bar_ticks: contours.majors.map(lg), bar_tick_text: contours.majors.map((v) => barLabel(v, resolveBar(look?.bar ?? {}) as NonNullable<ReturnType<typeof resolveBar>>, false)) } : {}),
      ...(contours.labels ? { label_text: contours.labels.texts, label_size_pt: Math.round(contours.labels.sizePx * 75) / 100, ...(contours.labels.colour ? { label_colour: contours.labels.colour } : {}) } : {}),
    };
  }
  return { cmap, ...(Object.keys(out).length ? { look: out } : {}) };
}
