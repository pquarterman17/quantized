// A NEW bar curve joins the side-by-side group of the plain bar curves already on its Y axis (Origin's grouped column, Excel's
// clustered column and matplotlib's `bar(x + offset)` recipe all put two bar series on one X next to each other; drawn at the
// same X the second hides the first). This is a rule for the moment bars are TURNED ON: a saved plot keeps the `barSide` it
// carries (absent = overlap, as it always drew), and a curve the user has stacked, floated or made a histogram never joins.
// An older release ignores `barSide` and draws the bars overlapping, exactly as before (workspaceForwardCompat: `barSide: K`).

import type { SeriesStyle } from "./types";

type Styles = Readonly<Record<number, SeriesStyle | undefined>>;

const plain = (s: SeriesStyle | undefined): s is SeriesStyle => !!s && !!s.bars && !s.stack && !s.float && !s.hist;

/** The `barSide` patches to write when `channel` is given bars: itself and each plain bar curve on its axis that is not yet
 *  in the group (all of them, or none: a group of one is drawn as a plain bar). Empty when there is no other bar curve there,
 *  or when `channel` is stacked, floating or a histogram. */
export function sideOnBarsOn(channel: number, styles: Styles, y2?: readonly number[] | null): Record<number, Partial<SeriesStyle>> {
  if (!plain({ ...styles[channel], bars: true })) return {};
  const axis = (ch: number) => !!y2?.includes(ch);
  const peers = Object.keys(styles).map(Number).filter((ch) => ch !== channel && axis(ch) === axis(channel) && plain(styles[ch]));
  if (peers.length === 0) return {};
  const out: Record<number, Partial<SeriesStyle>> = { [channel]: { barSide: true } };
  for (const ch of peers) if (!styles[ch]!.barSide) out[ch] = { barSide: true };
  return out;
}
