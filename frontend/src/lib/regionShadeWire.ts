// A plot's shaded regions as the export wire holds them (`FigureOverrides.region_shades`): ONE mapping for the single-figure export
// (`lib/figureViewOverrides.ts`) and for each panel of "Export page" (`lib/spatialPageExport.ts`), so a band the screen draws on a panel
// is on the page too. `axis: 1` rides explicitly (0 and absent both mean the primary axis); the backend resolves a right-axis band on a
// plot with no right axis, as the screen does.

import type { FigureOverrides } from "./figureOverrides";
import { readShadeOpacity } from "./objectLookRead";
import type { RegionShade } from "./types";

export function regionShadesWire(shades: readonly RegionShade[]): NonNullable<FigureOverrides["region_shades"]> {
  return shades
    .filter((r) => [r.x1, r.x2, r.y1, r.y2].every(Number.isFinite))
    .map((r) => ({
      x1: r.x1,
      x2: r.x2,
      y1: r.y1,
      y2: r.y2,
      fill: r.fill,
      ...(r.axis === 1 ? { axis: 1 as const } : {}),
      ...(r.fullHeight ? { full_height: true } : {}),
      ...(readShadeOpacity(r.opacity) !== undefined ? { opacity: readShadeOpacity(r.opacity) } : {}),
    }));
}
