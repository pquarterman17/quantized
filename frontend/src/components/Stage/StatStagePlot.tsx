// The focused Statistics stage's plot area — the flat canvas or the facet
// grid — split out of StatStage.tsx (P2.6 box 4) so the wrapper stays under
// the component ceiling once the summary table joined it. Owns the plot half
// of the selection link: the draws get the row selection's marks
// (`useStatGroupSelection.decorate*`), and a click on a category slot picks
// that group — in a facet panel, only the group's rows IN that panel.
//
// P2.6 box 1: the error-bar footnote ("Error bars: SE of the mean") sits in a
// strip reserved under the whole figure — one per figure, flat or faceted, as
// the export's footnote is — so it never covers a panel's own axis caption.

import type { LegendLook } from "../../lib/legendLookRead";
import { useMemo, type MouseEvent, type PointerEvent } from "react";

import type { AxisSlot } from "../../lib/groupAxis";
import { textFontCss, titleBandPx } from "../../lib/textFontCss";
import { useTitleBand } from "./useTitleBand";
import type { Annotation, AxisLabelStyle, Shape } from "../../lib/types";
import type { Accent, Theme } from "../../store/useApp";
import type { StatDrawData } from "./statRender";
import StatInsetBox from "./StatInsetBox";
import { sharedRidgeXTitle, singleRidgeLegend, withoutRidgeXTitle } from "./statFacetRidge";
import { openFigureDialog } from "../../store/figureDialogs";
import { titleLookCss } from "../../lib/titleLookCss";
import type { LookTarget } from "./statLookHit";
import StatStageCanvas from "./StatStageCanvas";
import type { StatGroupSelection } from "./useStatGroupSelection";
import type { FacetDraw } from "./useStatStageCompute";
import { FIGURE_FAMILY } from "../../lib/figureFont";
import { editStatText } from "../../store/inPlaceStat";
import { editFacetTitle, type FacetSource } from "../../store/inPlaceFacet";
import type { StatLegendRow } from "../../store/inPlaceStatLegend";
import { editPlotTitle } from "../../store/inPlaceTitles";
import type { DrawnText } from "./statTitleHit";

interface Props {
  draw: StatDrawData | null;
  drawFacets: FacetDraw[] | null;
  theme: Theme;
  accent: Accent;
  /** Null: no link (a non-categorical mode). */
  sel: StatGroupSelection | null;
  /** Space kept free on the right for the summary dock, px. */
  right: number;
  /** Space kept free at the top for the floating tool bar, px. */
  top?: number;
  /** Which error bar the figure draws (`statErrorNote.figureErrorNote`);
   *  null = none drawn, no footnote strip. */
  errorNote?: string | null;
  /** The plot title's and the legend's font (`PlotView.titleFont` / `legendFont`): a facet grid's panel titles and legends; a flat plot draws no title, its legends take the legend font. */
  titleFont?: AxisLabelStyle;
  legendFont?: AxisLabelStyle;
  /** The legend box look (`PlotView.legendLook`): text family and colour, the key's frame and background. */
  legendLook?: LegendLook;
  /** Draw the magnifier inset over a flat plot (the stage has asked `statInsetRefusal`). */
  showInset?: boolean;
  /** The plot's own legend setting (`PlotView.showLegend`): a multi-series bar draws its legend only while it is on (a facet grid: the first panel's, as the export). Default on. */
  showLegend?: boolean;
  /** The plot's title (`PlotView.plotTitle`) in its own font (`titleFont`), centred above a flat plot and a facet grid; "" or absent = none. The export carries the same text. */
  title?: string;
  /** The focused stage only: a double-click on an axis opens its Axis popup, and one on the title edits it in place. */
  onAxis?: (axis: "x" | "y" | "y2", numberTick: boolean) => void;
  onTitleEdit?: (title: string) => void;
  /** The focused stage only: what a facet panel's title is renamed through (the facet column's level), and the bar series a legend row names. */
  facetSource?: FacetSource | null;
  legendRows?: readonly StatLegendRow[];
  /** A page panel's own text and lines, drawn over its plot as the page has them (not editable). */
  notes?: { annotations: readonly Annotation[]; shapes: readonly Shape[] };
  /** Space kept free under the plot for the stage's notices (`StatNotices`), px. */
  room?: number;
  /** A right-click on the plot that nothing inside it claimed (`useStatFigureMenu`: Copy figure / Export figure…). */
  onContextMenu?: (e: MouseEvent) => void;
  /** A pointer-down on the plot, seen in the CAPTURE phase (a background window notes a right-click here before it is raised, and its plot replaced: `requestStatFigureMenu`). */
  onPointerDown?: (e: PointerEvent<HTMLDivElement>) => void;
}

/** Height of the footnote strip under the figure, px. */
const NOTE_H = 18;

/** The footnote strip's height for this note (none: 0), so a band above it can clear it. */
export const footPx = (errorNote: string | null | undefined): number => (errorNote ? NOTE_H * errorNote.split("\n").length : 0);

/** Height of the plot title's strip above the figure, px. */
const TITLE_H = 28;

/** One strip line per `\n` (the error-bar note, then the significance note). */
function ErrorNote({ text, right }: { text: string; right: number }) {
  return (
    <div
      data-testid="stat-error-note"
      title={text}
      style={{
        position: "absolute",
        left: 16,
        right: 8 + right,
        bottom: 2,
        fontFamily: FIGURE_FAMILY,
        fontSize: 10,
        fontStyle: "italic",
        color: "var(--text-dim)",
        pointerEvents: "none",
      }}
    >
      {text.split("\n").map((line, i) => (
        <div key={i} style={{ height: NOTE_H - 4, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
          {line}
        </div>
      ))}
    </div>
  );
}

/** `css` without its unset (undefined) parts, so spreading it over defaults only overrides what the user set. */
const definedOnly = (css: object) => Object.fromEntries(Object.entries(css).filter(([, v]) => v !== undefined));

/** A draw told whether to paint its legend: a bar's series (off unless told), and the split histogram's, split violin's,
 *  paired, lollipop and ridgeline legends (on unless told off; the ridgeline draws one only when its own option is on). Every other mode is returned as it is. */
const LEGEND_MODES: readonly string[] = ["bar", "histogram", "sideviolin", "paired", "lollipop", "ridgeline", "box", "violin", "strip"];
const withLegend = <T extends StatDrawData | null>(d: T, showLegend: boolean): T => (d && LEGEND_MODES.includes(d.mode) ? { ...d, showLegend } : d);

function drawnSlots(d: StatDrawData | null): readonly AxisSlot[] {
  return d && "slots" in d && d.slots ? d.slots : [];
}

const stageOf = (text: HTMLElement) => text.parentElement!.parentElement;

export default function StatStagePlot({ draw, drawFacets, theme, accent, sel, right, top = 0, errorNote = null, titleFont, legendFont, legendLook, showInset = false, showLegend = true, title = "", onAxis, onTitleEdit, facetSource, legendRows, notes, room = 0, onContextMenu, onPointerDown }: Props) {
  const [titleRef, laid] = useTitleBand(title, undefined, stageOf);
  const titleH = title ? Math.max(TITLE_H, titleBandPx(titleFont), laid && laid + 4) : 0; // a larger font, a long or a broken title takes its own room, never the plot's
  const decorate = sel?.decorate;
  const decorateFacets = sel?.decorateFacets;
  const shown = useMemo(() => withLegend(decorate ? decorate(draw) : draw, showLegend), [decorate, draw, showLegend]);
  const shownFacets = useMemo(() => {
    const panels = (decorateFacets ? decorateFacets(drawFacets) : drawFacets)?.map((f, i) => ({ ...f, draw: withLegend(f.draw, showLegend && (i === 0 || f.draw?.mode !== "bar")) }));
    return panels && withoutRidgeXTitle(singleRidgeLegend(panels)); // a ridgeline grid: one legend, and one x title (below)
  }, [decorateFacets, drawFacets, showLegend]);
  const gridTitle = shownFacets && sharedRidgeXTitle(shownFacets);

  const clickFor = (d: StatDrawData | null, panel?: string) => {
    const slots = drawnSlots(d);
    const text = onAxis ? { onText: (t: DrawnText) => editStatText(t, sel?.summary, slots, legendRows) } : {}; // the focused stage only: its titles and tick labels type in place
    // Wave 50: a double-click on a bar opens that series' look (fill, pattern, border), a selection or not.
    const looks = d?.mode === "bar" ? { onBarDoubleClick: (series: string) => openFigureDialog({ kind: "statBar", series }) }
      : d?.mode === "box" && panel === undefined ? { onBoxDoubleClick: (label: string) => { sel?.clear(); openFigureDialog({ kind: "statBox", label }); } } // plan item 53: a flat box plot's boxes
      : panel === undefined && (d?.mode === "violin" || d?.mode === "strip" || d?.mode === "paired") ? { onLookDoubleClick: (t: LookTarget) => { sel?.clear(); openFigureDialog(t.kind === "statPaired" ? { kind: "statPaired" } : { kind: t.kind, label: t.label }); } } : {}; // and a flat violin, strip or paired plot
    const sigMarks = panel === undefined && (d?.mode === "box" || d?.mode === "violin" || d?.mode === "strip" || d?.mode === "bar") ? { onSigDoubleClick: (id?: string) => openFigureDialog(id ? { kind: "statSigHand", mode: d.mode, id } : { kind: "statSig", mode: d.mode }) } : {}; // and the brackets and letters over them
    if (!sel || !slots.length || slots.some((s) => s.key == null)) return { ...looks, ...sigMarks, ...text };
    return {
      ...looks,
      ...sigMarks,
      ...text,
      slotCount: slots.length,
      onSlotClick: (i: number, e: MouseEvent) =>
        sel.select(slots[i].key as string, { toggle: e.ctrlKey || e.metaKey, range: e.shiftKey }, panel),
    };
  };

  const foot = footPx(errorNote);
  const titleFoot = gridTitle ? NOTE_H : 0; // the grid's one x title sits above the footnote strip
  const plot = shownFacets ? (
    <div
      style={{
        position: "absolute",
        // Longhands in both branches, never `inset`: the flat plot and the facet grid share this div, and React
        // clears the old `inset` (and with it `top`) without reapplying an unchanged `top`, so the grid sat
        // under the tool bar until the next resize (acceptance 14, C1).
        left: 8,
        top: Math.max(8, top + titleH),
        right: 8 + right,
        bottom: 8 + foot + titleFoot + room,
        display: "grid",
        gap: 8,
        gridTemplateColumns: `repeat(${Math.ceil(Math.sqrt(shownFacets.length))}, 1fr)`,
      }}
      onContextMenu={onContextMenu}
      onPointerDownCapture={onPointerDown}
    >
      {shownFacets.map((f) => (
        <div key={f.label} style={{ position: "relative", display: "flex", flexDirection: "column" }}>
          <div
            data-testid="stat-facet-title"
            title={onAxis ? "Double-click to rename this level" : undefined}
            onDoubleClick={onAxis ? (e) => (e.altKey ? undefined : editFacetTitle(e.currentTarget, f.label, facetSource)) : undefined}
            style={{
              fontFamily: FIGURE_FAMILY,
              color: "var(--text-dim)",
              padding: "0 2px 2px",
              fontSize: 10,
              ...definedOnly(textFontCss(titleFont)), ...definedOnly({ fontFamily: titleLookCss(titleFont).fontFamily, color: titleLookCss(titleFont).color }), // an unset part must not blank the stylesheet default above
            }}
          >
            {f.label}
          </div>
          <div style={{ position: "relative", flex: 1, minHeight: 0 }}>
            <StatStageCanvas data={f.draw} theme={theme} accent={accent} legendFont={legendFont} legendLook={legendLook} onAxis={onAxis} {...clickFor(f.draw, f.label)} />
          </div>
        </div>
      ))}
    </div>
  ) : (
    <div style={{ position: "absolute", left: 0, top: top + titleH, right, bottom: foot + room }} onContextMenu={onContextMenu} onPointerDownCapture={onPointerDown}>
      <StatStageCanvas data={shown} theme={theme} accent={accent} legendFont={legendFont} legendLook={legendLook} onAxis={onAxis} notes={notes ?? !!onAxis} {...clickFor(shown)} />
      {showInset && shown && <StatInsetBox draw={shown} theme={theme} accent={accent} legendFont={legendFont} legendLook={legendLook} />}
    </div>
  );
  return (
    <>
      {title && (
        <div
          data-testid="stat-plot-title"
          title={onTitleEdit ? "Double-click to edit the title" : undefined}
          onDoubleClick={onTitleEdit ? (e) => (e.altKey ? undefined : editPlotTitle(e.currentTarget)) : undefined}
          style={{
            position: "absolute", left: 0, right, top, height: titleH, display: "grid", placeItems: "center", pointerEvents: onTitleEdit ? "auto" : "none",
            fontSize: 14, color: "var(--text)", textAlign: "center", ...definedOnly(textFontCss(titleFont)), ...titleLookCss(titleFont),
          }}
        >
          <div ref={titleRef} style={{ whiteSpace: "pre-line", overflowWrap: "anywhere" }}>{title}</div>
        </div>
      )}
      {plot}
      {gridTitle && (
        <div
          data-testid="stat-grid-x-title"
          style={{ position: "absolute", left: 8, right: 8 + right, bottom: foot + room, height: NOTE_H, display: "grid", placeItems: "center", pointerEvents: "none", fontFamily: FIGURE_FAMILY, fontSize: 11, color: "var(--text)" }}
        >
          {gridTitle}
        </div>
      )}
      {errorNote && <ErrorNote text={errorNote} right={right} />}
    </>
  );
}
