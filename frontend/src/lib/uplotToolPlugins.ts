// The tool-dock plugin family, one LAZY chunk (bundle diet slice 27,
// plans/BUNDLE_HEADROOM.md): the pointer tools (pan, cursor readout, measure,
// region statistics -- lib/uplotPointerTools.ts) and the region-analysis tools
// (integrate / FWHM -- lib/uplotRegionTools.ts). None of them runs until its
// tool is picked, or until an integral or FWHM result exists, which takes
// that tool first. `buildOpts` reads this module through `toolPlugins()`
// (lib/axisExtrasHook.ts) and skips them while it is still loading.

export { measurePlugin, panPlugin, readoutPlugin, statsPlugin, unsortedCursorPlugin } from "./uplotPointerTools";
export { hoverPlugin } from "./uplotHoverTools";
export { fwhmPlugin, integratePlugin } from "./uplotRegionTools";
export { lassoPlugin, pickPlugin } from "./uplotLasso";
// ...and the toolbar's optional button captions (Preferences ▸ Plot), which ride this chunk's loader.
export { syncToolbarLabels } from "./plotToolbarLabels";
export { gesturePlugins } from "./uplotGestureTools";
export { regionPlugins } from "./uplotRegionPlugins";
export { rangeHandlesFor } from "./uplotRangeHandles";
