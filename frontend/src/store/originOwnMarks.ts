// The two view fields an Origin apply SHARES with the user (F-1613): `axisLabelStyles` (an apply writes the "Show title" switch, and the size
// of a Pareto page's titles) and `statMarks` (the marks and looks a box, violin, bar or histogram record holds). These functions take out
// what the records of a page write, so what is left is the user's. Lazy with the apply bodies.

import { withBarSeriesLooks } from "../lib/originBarLook";
import { hiddenTitleStyles } from "../lib/originHiddenTitles";
import { paretoTextPatch } from "../lib/originStatText";
import type { StatMarksByMode } from "../lib/plotviewSanitize";
import type { AxisLabelStyles, Dataset, OriginFigure } from "../lib/types";
import { originApplyLibs } from "./originApplyLibs";

/** One layer of the page: what it records, and the sheet it draws. */
export interface PageLayer { figure: OriginFigure; datasetId: string | null }

/** The axis title fonts without what an apply of a layer of this page wrote: the "Show title" switch, and the size of a Pareto page's titles. */
export function ownTitleStyles(styles: AxisLabelStyles, page: readonly PageLayer[]): AxisLabelStyles {
  const { y, ...rest } = hiddenTitleStyles(styles, {});
  const written = page.some((m) => y?.size !== undefined && paretoTextPatch(m.figure, { axisLabelStyles: {} })?.axisLabelStyles?.y?.size === y.size);
  const { size, ...font } = y ?? {};
  const kept = written ? font : { ...font, ...(size === undefined ? {} : { size }) };
  return Object.keys(kept).length ? { ...rest, y: kept } : rest;
}

/** The marks of the statistics plot without the entries the records of the page's layers write: by plot type, then key, the looks by series name. */
export function ownStatMarks(marks: StatMarksByMode, page: readonly PageLayer[], datasets: readonly Dataset[]): StatMarksByMode {
  const out = structuredClone(marks);
  const libs = originApplyLibs(); // loaded: only an apply asks
  if (!libs) return out;
  for (const m of page) {
    const ds = datasets.find((d) => d.id === m.datasetId);
    const written = withBarSeriesLooks(libs.figureStatState(m.figure, ds), ds ? libs.figureChannelSelection(m.figure, ds) : null, ds).statMarks;
    for (const [mode, by] of Object.entries(written ?? {}) as [keyof StatMarksByMode, object][]) {
      const mine = out[mode] as Record<string, unknown> | undefined;
      for (const [key, value] of Object.entries(by)) {
        if (!mine) continue;
        if (key === "seriesLooks" && mine[key]) for (const name of Object.keys(value as object)) delete (mine[key] as Record<string, unknown>)[name];
        if (key !== "seriesLooks" || !Object.keys(mine[key] ?? {}).length) delete mine[key];
      }
      if (mine && !Object.keys(mine).length) delete out[mode];
    }
  }
  return out;
}

/** `page` (the record's marks) over `own` (the user's, as `ownStatMarks` leaves them): each plot type and key of the record, every other entry kept. */
export function withOwnStatMarks(own: StatMarksByMode, page: StatMarksByMode | undefined): { statMarks?: StatMarksByMode } {
  if (!page) return {};
  const out = { ...own };
  for (const mode of Object.keys(page) as (keyof StatMarksByMode)[]) {
    const [a, b] = [own[mode], page[mode]];
    out[mode] = { ...a, ...b, ...(a?.seriesLooks && b?.seriesLooks ? { seriesLooks: { ...a.seriesLooks, ...b.seriesLooks } } : {}) };
  }
  return { statMarks: out };
}
