// The ternary field's palette beyond the four canvas colormaps (`TernaryField.look`, opaque in the eager loader like `path`):
// the same palette list the 2-D map offers (`lib/mapLook.ts`) and reversal. The figure is a server render, so the
// matplotlib name is all it needs. Own colour stops, colours beyond the range and a centre are the 2-D map's; here they
// are not offered, and a stored one is ignored. Lazy: only the ternary workshop imports it.

import { COLORMAPS, type ColormapName } from "../../../lib/colormap";
import { mplName, PALETTE_CHOICES } from "../../../lib/mapLook";
import type { TernaryField } from "../../../lib/ternaryProject";

export interface TernaryPalette {
  name?: string;
  reverse?: boolean;
}

/** The saved palette choice, validated: a known name and a boolean, nothing else. */
export function ternaryPalette(field: Pick<TernaryField, "look">): TernaryPalette {
  const p = field.look?.palette;
  const o = typeof p === "object" && p !== null && !Array.isArray(p) ? (p as Record<string, unknown>) : {};
  return {
    ...(typeof o.name === "string" && PALETTE_CHOICES.some((c) => c.key === o.name) ? { name: o.name } : {}),
    ...(o.reverse === true ? { reverse: true } : {}),
  };
}

/** The palette key the select shows. */
export const ternaryChoice = (field: TernaryField): string => ternaryPalette(field).name ?? field.cmap;

/** matplotlib's colormap name for the field: the choice, reversed on request. Without a look this is what the figure always had. */
export function ternaryMplCmap(field: TernaryField): string {
  const { name, reverse } = ternaryPalette(field);
  return mplName(name ?? field.cmap, reverse === true);
}

/** The field with palette `key` chosen: a built-in colormap goes to `cmap`, another palette to `look`. */
export function withTernaryChoice(field: TernaryField, key: string): Partial<TernaryField> {
  const { reverse } = ternaryPalette(field);
  const keep = reverse ? { reverse: true } : {};
  if (key in COLORMAPS) return { cmap: key as ColormapName, look: reverse ? { palette: keep } : undefined };
  return { look: { palette: { name: key, ...keep } } };
}

export function withTernaryReverse(field: TernaryField, reverse: boolean): Partial<TernaryField> {
  const { name } = ternaryPalette(field);
  return { look: name || reverse ? { palette: { ...(name ? { name } : {}), ...(reverse ? { reverse: true } : {}) } } : undefined };
}
