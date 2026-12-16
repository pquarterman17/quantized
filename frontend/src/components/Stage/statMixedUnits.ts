// Fail closed on a value axis shared by channels of different units. "Group by (per channel)" puts every plotted channel
// on ONE value axis, and a bar chart puts its series on one too: Resistance (Ohm, ~1e3) beside Moment (emu, ~1e-4) draws
// the small channel as a flat zero bar or a hairline violin, a wrong picture that looks like data. The stage refuses to
// draw it and says why, rather than drawing it silently.

import { useMemo } from "react";

import type { DataStruct } from "../../lib/types";
import type { StatMode } from "../../lib/statstage";
import { channelLabelUnit } from "./statAxisLabels";
import type { StatDrawData } from "./statRender";
import type { FacetDraw } from "./useStatStageCompute";

type Drawn = { draw: StatDrawData | null; drawFacets: FacetDraw[] | null };
/** The modes that lay every plotted channel on one value axis when no group column is picked. */
const CHANNEL_GROUPED: ReadonlySet<StatMode> = new Set(["box", "violin", "strip", "ridgeline", "sideviolin", "lollipop"]);

const unitOf = (data: DataStruct, c: number): string => channelLabelUnit(data, c).unit.trim();

/** The refusal text, or null when the channels on the value axis agree on a unit (a channel with no unit is unknown, not different). */
export function mixedUnitsMessage(
  mode: StatMode, groupCol: number | null, plotted: readonly number[], barChannels: readonly number[], data: DataStruct | null | undefined,
): string | null {
  if (!data) return null;
  const channels = mode === "bar" ? barChannels : CHANNEL_GROUPED.has(mode) && groupCol == null ? plotted : [];
  const seen = new Map<string, string>(); // lower-cased unit -> "Name (unit)"
  for (const c of channels) {
    const u = unitOf(data, c);
    if (u && !seen.has(u.toLowerCase())) seen.set(u.toLowerCase(), `${channelLabelUnit(data, c).label} (${u})`);
  }
  if (seen.size < 2) return null;
  return `These channels have different units (${[...seen.values()].join(", ")}), so one value axis would draw the smaller as flat zero. `
    + "Plot channels of one unit (Y selection), or pick a group-by column and one value column.";
}

/** The stage's `error` / `draw` / `drawFacets`, with the draws withheld (and the refusal as the error) on mixed units. */
export function useMixedUnitGate(
  mode: StatMode, groupCol: number | null, plotted: readonly number[], barChannels: readonly number[], data: DataStruct | null | undefined,
  error: string | null, shown: Drawn,
): { error: string | null } & Drawn {
  const refusal = useMemo(() => mixedUnitsMessage(mode, groupCol, plotted, barChannels, data), [mode, groupCol, plotted, barChannels, data]);
  return refusal ? { error: refusal, draw: null, drawFacets: null } : { error, draw: shown.draw, drawFacets: shown.drawFacets };
}
