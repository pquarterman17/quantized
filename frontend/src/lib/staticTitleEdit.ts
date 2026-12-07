// The title look for a plot that draws titles but takes no edits from them: a background window, a snapshot, the panels of a stack or a
// small-multiples grid. `buildOpts` reads `axisLabelEdit.styles` for the family, colour, angle and "Show title" of an axis title and the
// top X title (`lib/titleLook.ts`) and `.offsets` for a dragged title; with `interactive: false` no drag, double-click or menu is wired, so
// the callbacks are never called. One object per (styles, offsets) pair, so a viewport's rebuild deps stay still.

import type { AxisLabelEditOpts } from "./uplotRichLabels";
import type { AxisLabelOffsets, AxisLabelStyles } from "./types";

const NO_OFFSETS: AxisLabelOffsets = {};
const noop = (): void => undefined;
const cache = new WeakMap<AxisLabelStyles, WeakMap<AxisLabelOffsets, AxisLabelEditOpts>>();

/** The static bridge for `styles` (and `offsets`: none = no title moved); null where no title has a look, so the plot is built exactly as before. */
export function staticTitleEdit(styles: AxisLabelStyles | undefined, offsets: AxisLabelOffsets = NO_OFFSETS): AxisLabelEditOpts | null {
  if (!styles || Object.keys(styles).length === 0) return null;
  let byOffsets = cache.get(styles);
  if (!byOffsets) cache.set(styles, (byOffsets = new WeakMap()));
  let bridge = byOffsets.get(offsets);
  if (!bridge) byOffsets.set(offsets, (bridge = { offsets, styles, interactive: false, onMove: noop, onReset: noop, onContextMenu: noop }));
  return bridge;
}
