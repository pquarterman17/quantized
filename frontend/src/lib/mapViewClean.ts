// The one read boundary of a saved map view's optional parts (scale bar, look), applied by `lib/workspace.ts` after the
// eager sanitizer, which keeps those objects as it found them.

import { cleanMapLooks } from "./mapLook";
import { cleanScaleBars } from "./mapScaleBarOptions";
import type { MapViewMap } from "./mapView";

export const cleanMapViews = (views: MapViewMap): MapViewMap => cleanMapLooks(cleanScaleBars(views));
