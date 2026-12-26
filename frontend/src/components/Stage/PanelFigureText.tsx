// The text a facet grid and an x-break row draw around their panels, as the single plot does: the break row's and the facet grid's plot
// title above it and its ONE legend (the export's, inside the last panel), and a facet panel's own legend when it holds
// more than one series. All of it takes `PlotView.titleFont` / `legendFont` (#1276). LAZY: `MultiPanelStage` loads it
// the first time one of them has something to say. Screen = export is pinned by `tests/fixtures/wire/panel_text.json`.

import { useEffect, useLayoutEffect, useState, type RefObject } from "react";
import { createPortal } from "react-dom";
import { useShallow } from "zustand/react/shallow";

import { breakPanelsOf, facetPanelsOf, type Composition } from "../../lib/composition";
import type { PlotSeriesSpec } from "../../lib/plotdata";
import { snapshotView } from "../../lib/plotview";
import { textFontCss } from "../../lib/textFontCss";
import { useActiveDataset, useApp } from "../../store/useApp";
import { titleLookCss } from "../../lib/titleLookCss";
import BackgroundLegend from "../windows/BackgroundLegend";
import { TITLE_TOP } from "./FacetRefusalNote";
import { useTitleBand } from "./useTitleBand";

interface Group { series: PlotSeriesSpec[]; channels: number[] }

/** The series of every break panel once, in panel order: the export's one legend lists the request's series. */
function breakGroup(panels: readonly { payload: { series: PlotSeriesSpec[] }; channels: number[] }[]): Group {
  const seen = new Map<number, PlotSeriesSpec>();
  for (const p of panels) p.channels.forEach((ch, i) => { if (!seen.has(ch)) seen.set(ch, p.payload.series[i]); });
  return { series: [...seen.values()], channels: [...seen.keys()] };
}

/** The export draws a facet panel's legend two points under the legend size (`calc/figure_facets.draw_facet_grid`) unless a
 *  legend font is set, which it draws as is. 2 pt in CSS px. The screen's legend size is `--font-size` (the single plot's). */
export const FACET_LEGEND_LESS = "calc(var(--font-size) - 2.667px)";

/** A cell a legend is placed inside (its box is positioned against the cell). */
function anchored(cell: HTMLElement): HTMLElement {
  cell.style.position = "relative";
  return cell;
}

const stageOf = (title: HTMLElement) => title.parentElement;

export default function PanelFigureText({ hostRef, composition, isDarkBg, inkColor, onBand }: {
  hostRef: RefObject<HTMLDivElement | null>;
  composition: Composition | null;
  isDarkBg: boolean;
  inkColor?: string;
  /** The height the title takes as laid out: the panels start under it. */
  onBand?: (px: number) => void;
}) {
  const view = useApp(useShallow((s) => snapshotView(s)));
  const defaultTrace = useApp((s) => s.defaultTrace);
  const active = useActiveDataset();
  const brk = breakPanelsOf(composition);
  const facet = facetPanelsOf(composition);
  const [titleRef, band] = useTitleBand(view.plotTitle, view.titleFont, stageOf);
  useLayoutEffect(() => onBand?.(band), [onBand, band]);
  const [cells, setCells] = useState<HTMLElement[]>([]);
  useEffect(() => {
    const host = hostRef.current;
    if (!(facet || brk) || !host) return setCells([]);
    const read = () => setCells((was) => {
      // the panels: a break row also holds the seam glyphs between them (aria-hidden)
      const now = (Array.from(host.children) as HTMLElement[]).filter((c) => !c.hasAttribute("aria-hidden"));
      return was.length === now.length && was.every((c, i) => c === now[i]) ? was : now;
    });
    read();
    const watch = new MutationObserver(read); // the grid builds its cells after this renders
    watch.observe(host, { childList: true });
    return () => watch.disconnect();
  }, [hostRef, facet, brk]);
  if (!active) return null;
  const legend = (g: Group) => (
    <BackgroundLegend
      dataset={active} view={view} series={g.series} plotted={g.channels} staggeredRows={0} noMore
      styleList={g.channels.map((ch) => view.seriesStyles[ch])} hidden={g.channels.map((ch) => view.hiddenChannels.includes(ch))}
      isDarkBg={isDarkBg} inkColor={inkColor} defaultTrace={defaultTrace}
    />
  );
  return (
    <>
      {(brk || facet) && view.plotTitle.trim() ? (
        <div ref={titleRef} className="u-title" style={{ position: "absolute", top: TITLE_TOP, left: 8, right: 8, textAlign: "center", ...textFontCss(view.titleFont), ...titleLookCss(view.titleFont) }}>
          {view.plotTitle}
        </div>
      ) : null}
      {brk && view.showLegend && cells.length === brk.length
        ? createPortal(legend(breakGroup(brk)), anchored(cells[brk.length - 1]), "break-legend") // the export's: the LAST panel
        : null}
      {facet && view.showLegend
        ? facet.map((p, i) => {
            const cell = cells[i];
            if (!cell || p.payload.series.length < 2) return null; // the export's rule: a panel of more than one series
            // no legend font set: the export's legend size - 2; a font set rides on the legend itself (`--lg-fs`), which wins
            cell.style.setProperty("--lg-fs", FACET_LEGEND_LESS);
            return createPortal(legend({ series: p.payload.series, channels: p.channels }), anchored(cell), `facet-legend-${i}`);
          })
        : null}
    </>
  );
}
