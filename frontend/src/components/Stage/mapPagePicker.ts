// The toolbar's Colormap picker names what the map draws. An imported Origin heat-map page draws its own
// colour list until the user picks a map (`useMapPage`), and the picker used to say "viridis" over it
// (#1428, pass 30 C2). While the page's colours are drawn, the picker shows "Origin (imported)" as an extra,
// selected option; choosing it again is a no-op (it is what is drawn), and choosing any named map takes over.

import type { ColormapName } from "../../lib/colormap";

export const ORIGIN_PAGE_COLOURS = "Origin (imported)";

/** The toolbar's `cmap` / `cmapOptions` props (typed as the toolbar takes them: the extra entry is a label, never stored). */
export function mapPickerView(picked: ColormapName, drawsPage: boolean, names: readonly string[]): { cmap: ColormapName; cmapOptions: string[] } {
  return drawsPage ? { cmap: ORIGIN_PAGE_COLOURS as ColormapName, cmapOptions: [ORIGIN_PAGE_COLOURS, ...names] } : { cmap: picked, cmapOptions: [...names] };
}
