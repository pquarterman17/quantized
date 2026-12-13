// What a colormap PICK (toolbar or right-click menu) writes into a map view. Lazy, with the map-view writers.
//
// An imported Origin heat-map page draws its own colour list while the default colormap is chosen and the look names no
// palette (`lib/mapLook.ts` `resolveCmap`). "viridis" IS that default, so picking viridis over such a page changed nothing
// stored, and the page's colours stayed. A pick over a page therefore records itself the way the Colour map popup does
// (`mapColourDraft.storeOf`): `look.palette.name = "viridis"`, which every release already reads as "viridis, not the page".
// No new field, so an older release draws the same colours. A pick of any named map also clears a palette name left by an
// earlier pick, which would otherwise win over the new colormap.
import type { ColormapName } from "../lib/colormap";
import type { MapLook } from "../lib/mapLook";
import type { MapViewState } from "../lib/mapView";

/** The view after picking `colormap`; `pageColours` = the map has an imported page whose own colours the default would draw. */
export function pickColormap(v: MapViewState, colormap: ColormapName, pageColours: boolean): MapViewState {
  const { look, ...rest } = v;
  const { name: _name, ...others } = look?.palette ?? {};
  const palette = { ...(pageColours && colormap === "viridis" ? { name: "viridis" } : {}), ...others };
  const { palette: _old, ...more } = look ?? {};
  const next: MapLook = { ...more, ...(Object.keys(palette).length > 0 ? { palette } : {}) };
  return { ...rest, colormap, ...(Object.keys(next).length > 0 ? { look: next } : {}) };
}

/** True when picking `colormap` would change nothing (the same colormap and no palette name to add or clear). */
export function pickIsNoop(v: MapViewState, colormap: ColormapName, pageColours: boolean): boolean {
  if (v.colormap !== colormap) return false;
  const name = v.look?.palette?.name;
  return pageColours && colormap === "viridis" ? name === "viridis" : name === undefined;
}
