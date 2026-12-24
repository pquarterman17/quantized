// The "no curve is inside the fixed axis range" notice of a MULTI-PANEL view (a stack, a facet grid, an x-break row, a page
// grid): ONE notice for the whole view, shown only when every panel draws nothing under the range it is drawn with (the single
// plot's own notice is RangeHiddenNotice). It stays silent whenever it is not sure (lib/panelRangeHidden). A stack, a facet grid
// and an x-break row are drawn under the plot's own ranges, so "Reset to autoscale" (one undoable step) clears them; the panels of
// a page grid hold ranges of their own (they came with the figure), so there it says so and changes nothing.

import { useMemo } from "react";

import { breakPanelsOf, facetPanelsOf, type Composition } from "../../lib/composition";
import type { SpatialPanel } from "../../lib/multipanel";
import { everyPanelHidesEverything, type PanelRange } from "../../lib/panelRangeHidden";
import type { PlotPayload } from "../../lib/plotdata";
import { anyRangeFixed, type FixedRanges, type InkContext } from "../../lib/rangeHidesAll";
import type { DefaultTrace, SeriesStyle } from "../../lib/types";
import { resetAxisRanges } from "../../store/axisRangeReset";
import { useApp } from "../../store/useApp";
import type { SpatialFetch } from "./spatialPanelFetch";
import { describeRanges } from "./RangeHiddenNotice";
import { Button } from "../primitives/ButtonSelect";

interface Props {
  composition: Composition | null;
  /** The stack's one payload (every plotted channel; null when the view is not a stack). */
  stack: PlotPayload | null;
  stackChannels: readonly number[];
  /** A page grid's panels (the ones that have a sheet) with the payload each was drawn from, in the same order. */
  spatialPanels: readonly SpatialPanel[] | null;
  spatialPayloads: readonly (SpatialFetch | null)[];
  defaultTrace: DefaultTrace | undefined;
}

export default function PanelRangeNotice({ composition, stack, stackChannels, spatialPanels: spatial, spatialPayloads, defaultTrace }: Props) {
  const xLim = useApp((s) => s.xLim), yLim = useApp((s) => s.yLim);
  const xScale = useApp((s) => s.xScale), yScale = useApp((s) => s.yScale);
  const seriesStyles = useApp((s) => s.seriesStyles);
  const layers = useApp((s) => s.layers.length);
  const errKeyCount = useApp((s) => Object.keys(s.errKeys).length);
  const errorRoles = useApp((s) => s.datasets.find((d) => d.id === s.activeId)?.errorRoles?.length ?? 0);
  const shown = useMemo(() => {
    const ink = (channels: readonly number[], more: boolean, styles: Readonly<Record<number, SeriesStyle>> = seriesStyles): InkContext => ({
      styles: channels.map((ch) => styles[ch]), defaultTrace, moreInk: more || layers > 0 || errKeyCount > 0 || errorRoles > 0, xScale, yScale,
    });
    const facets = facetPanelsOf(composition), breaks = breakPanelsOf(composition);
    let panels: PanelRange[] = [];
    let ranges: FixedRanges = { xLim, yLim };
    let resettable = true;
    if (spatial) {
      // each page panel keeps the ranges it came with; a statistics panel or one still loading makes the test unsure
      resettable = false;
      panels = spatial.map((p, i) => {
        const entry = spatialPayloads[i] ?? null;
        const own: FixedRanges = { xLim: p.xLim, yLim: p.yLim };
        return {
          payload: p.stat || !entry ? null : entry.payload, ranges: own,
          ctx: { ...ink(p.yKeys, entry ? entry.errorBars.size + entry.errorSpans.size > 0 : true, p.seriesStyles ?? {}), xScale: p.xLog ? "log" : "linear", yScale: p.yLog ? "log" : "linear" },
        };
      });
    } else if (breaks) {
      ranges = { yLim }; // each segment keeps its own x range; only a typed y range can hide a segment
      panels = breaks.map((p) => ({ payload: p.payload, ranges, ctx: ink(p.channels, false) }));
    } else if (facets) {
      ranges = { xLim };
      panels = facets.map((p) => ({ payload: p.payload, ranges, ctx: ink(p.channels, false) }));
    } else if (stack) {
      ranges = { xLim }; // a stack panel autoscales its own Y
      panels = stack.series.map((s, i) => ({
        payload: { ...stack, data: [stack.data[0], stack.data[i + 1]] as PlotPayload["data"], series: [{ ...s, axis: 0 }] },
        ranges, ctx: ink([stackChannels[i] ?? -1], false),
      }));
    }
    if (panels.length === 0) return null;
    const fixed = spatial ? panels.some((p) => anyRangeFixed(p.ranges)) : anyRangeFixed(ranges);
    return fixed && everyPanelHidesEverything(panels) ? { ranges, resettable, spatial: !!spatial } : null;
  }, [composition, stack, stackChannels, spatial, spatialPayloads, defaultTrace, xLim, yLim, xScale, yScale, seriesStyles, layers, errKeyCount, errorRoles]);
  if (!shown) return null;
  return (
    <div
      role="status"
      data-range-hidden-notice=""
      className="qzk-glass"
      style={{ position: "absolute", top: "45%", left: "50%", transform: "translate(-50%, -50%)", zIndex: 5, maxWidth: "80%", display: "flex", alignItems: "center", gap: 8, padding: "4px 8px", fontSize: 12 }}
    >
      <span>
        {shown.spatial
          ? "No panel of this page has a curve inside its own fixed axis range."
          : `No curve of this view is inside the fixed axis range (${describeRanges(shown.ranges)}).`}
      </span>
      {shown.resettable && <Button type="button" onClick={() => resetAxisRanges()}>Reset to autoscale</Button>}
    </div>
  );
}
