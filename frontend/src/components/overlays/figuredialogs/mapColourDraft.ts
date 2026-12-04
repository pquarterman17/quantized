// The "Colour map" popup's draft: what the Colours and Colour bar tabs edit before Apply, and its translation to and from
// what the store keeps (`MapViewState.colormap` and `.look`, `lib/mapLook.ts`). Pure, so the rules are tested without the popup.

import type { CmapSpec, ColormapName } from "../../../lib/colormap";
import { COLORMAPS } from "../../../lib/colormap";
import type { MapKind, MapLevelsLook, MapLinesLook } from "../../../lib/mapLookContour";
import { cleanMapLook, hexOf, type MapBarLook, type MapLook, PALETTE_CHOICES, type PaletteStop, rampColour } from "../../../lib/mapLook";

export const CHOICE_PAGE = "page";
export const CHOICE_CUSTOM = "custom";

export interface ColourDraft {
  /** `page` (an imported Origin page's own list), `custom` (the user's stops) or a palette key. */
  choice: string;
  reverse: boolean;
  stops: PaletteStop[];
  centre: number | undefined;
  under: string | undefined;
  over: string | undefined;
  bad: string | undefined;
  bar: MapBarLook;
  /** undefined = the Contour toggle decides (a map saved before kinds). */
  kind: MapKind | undefined;
  levels: MapLevelsLook;
  lines: MapLinesLook;
}

/** The popup's starting point: the saved look, with what the map draws today as the choice. */
export function draftOf(colormap: ColormapName, look: MapLook | undefined, hasPage: boolean): ColourDraft {
  const p = look?.palette;
  return {
    choice: p?.stops ? CHOICE_CUSTOM : (p?.name ?? (hasPage && colormap === "viridis" ? CHOICE_PAGE : colormap)),
    reverse: p?.reverse === true,
    stops: p?.stops ? p.stops.map((s) => ({ ...s })) : [],
    centre: p?.centre,
    under: p?.under,
    over: p?.over,
    bad: p?.bad,
    bar: { ...look?.bar },
    kind: look?.kind,
    levels: { ...look?.levels },
    lines: { ...look?.lines },
  };
}

/** Whether a centre value can apply to the draft's palette: a diverging one, or the user's own colours. */
export const canCentre = (choice: string): boolean => choice === CHOICE_CUSTOM || PALETTE_CHOICES.some((c) => c.key === choice && c.diverging);

/** What to store for a draft: the colormap (the four built-in keys) and the cleaned look (undefined when nothing is set). */
export function storeOf(d: ColourDraft, colormap: ColormapName, hasPage: boolean): { colormap: ColormapName; look: MapLook | undefined } {
  const legacy = d.choice in COLORMAPS;
  const next = legacy ? (d.choice as ColormapName) : d.choice === CHOICE_PAGE ? "viridis" : colormap;
  const name = d.choice === CHOICE_PAGE || d.choice === CHOICE_CUSTOM ? undefined : legacy && !(d.choice === "viridis" && hasPage) ? undefined : d.choice;
  const palette = {
    ...(name ? { name } : {}),
    ...(d.reverse ? { reverse: true } : {}),
    ...(d.choice === CHOICE_CUSTOM && d.stops.length >= 2 ? { stops: d.stops } : {}),
    ...(d.centre !== undefined && canCentre(d.choice) ? { centre: d.centre } : {}),
    ...(d.under ? { under: d.under } : {}),
    ...(d.over ? { over: d.over } : {}),
    ...(d.bad ? { bad: d.bad } : {}),
  };
  return { colormap: next, look: cleanMapLook({ palette, bar: d.bar, kind: d.kind, levels: d.levels, lines: d.lines }) };
}

/** `n` evenly spaced stops sampled from a ramp: the starting list of "own colours". An imported page's list keeps its own stops. */
export function seedStops(cmap: CmapSpec, pageStops: CmapSpec | null, n = 5): PaletteStop[] {
  const list = pageStops && typeof pageStops !== "string" ? pageStops : null;
  if (list) {
    const keep = list.length > 64 ? 64 : list.length;
    return Array.from({ length: keep }, (_, i) => ({ at: keep === 1 ? 0 : i / (keep - 1), color: hexOf(list[Math.round((i * (list.length - 1)) / Math.max(1, keep - 1))]) }));
  }
  return Array.from({ length: n }, (_, i) => ({ at: i / (n - 1), color: hexOf(rampColour(cmap, i / (n - 1))) }));
}

/** One stop per line, `position colour` (position 0-100, in percent) or just `colour` (evenly spaced). */
export const stopsText = (stops: readonly PaletteStop[]): string => stops.map((s) => `${Math.round(s.at * 10000) / 100} ${s.color}`).join("\n");

/** The stops a pasted text describes, or null when it holds fewer than two valid lines. `#rrggbb` lines without a position are spread evenly. */
export function parseStopsText(text: string): PaletteStop[] | null {
  const rows = text.split(/[\n,;]+/).map((r) => r.trim()).filter(Boolean);
  const parsed = rows.map((r) => {
    const m = /^(?:(\d+(?:\.\d+)?)\s*%?\s+)?(#[0-9a-f]{6})$/i.exec(r);
    return m ? { pos: m[1] === undefined ? null : Number(m[1]), color: m[2].toLowerCase() } : null;
  });
  if (parsed.length < 2 || parsed.some((p) => p === null)) return null;
  const items = parsed as { pos: number | null; color: string }[];
  if (items.some((p) => p.pos !== null && p.pos > 100)) return null;
  const stops = items.map((p, i) => ({ at: p.pos === null ? i / (items.length - 1) : p.pos / 100, color: p.color }));
  return stops.slice(0, 64).sort((a, b) => a.at - b.at);
}
