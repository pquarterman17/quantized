// The two view fields an Origin apply SHARES with the user (F-1613): `axisLabelStyles` (an apply writes the "Show title" switch, and the size
// of a Pareto page's titles) and `statMarks` (the marks and looks a box, violin, bar or histogram record holds). These functions take out
// what the records of a page write, so what is left is the user's. Lazy with the apply bodies.

import { withBarSeriesLooks } from "../lib/originBarLook";
import { categoryLookSelection } from "../lib/originBarCategory";
import { categoryChartData } from "../lib/originCategoryJoin";
import { hiddenTitleStyles } from "../lib/originHiddenTitles";
import { paretoTextPatch } from "../lib/originStatText";
import type { StatMarksByMode } from "../lib/plotviewSanitize";
import type { AxisLabelStyles, Dataset, OriginFigure } from "../lib/types";
import { originApplyLibs } from "./originApplyLibs";

/** One layer of the page: what it records, and the sheet it draws. */
export interface PageLayer { id?: string; figure: OriginFigure; datasetId: string | null }

/** The axis title fonts without what an apply of a layer of this page wrote: the "Show title" switch, and the size of a Pareto page's titles. */
export function ownTitleStyles(styles: AxisLabelStyles, page: readonly PageLayer[]): AxisLabelStyles {
  const { y, ...rest } = hiddenTitleStyles(styles, {});
  const written = page.some((m) => y?.size !== undefined && paretoTextPatch(m.figure, { axisLabelStyles: {} })?.axisLabelStyles?.y?.size === y.size);
  const { size, ...font } = y ?? {};
  const kept = written ? font : { ...font, ...(size === undefined ? {} : { size }) };
  return Object.keys(kept).length ? { ...rest, y: kept } : rest;
}

/** The marks an apply of layer `m` writes: from the sheet it draws, which for a chart over text categories (or a text column) is the data set
 *  the apply built for it (`stageCategoryDataset`, `stageStatTextDataset`), with that data set's series names. */
function writtenMarks(m: PageLayer, datasets: readonly Dataset[], libs: NonNullable<ReturnType<typeof originApplyLibs>>): StatMarksByMode {
  const built = m.id === undefined ? undefined : datasets.find((d) => d.data.metadata?.origin_overlay_entry === m.id);
  const ds = built ?? datasets.find((d) => d.id === m.datasetId);
  if (!ds) return {};
  const category = m.figure.bar_categories ? categoryChartData(m.figure, datasets) : null;
  const selection = libs.figureChannelSelection(m.figure, ds) ?? (category ? categoryLookSelection(m.figure, category.ys) : null);
  return withBarSeriesLooks(libs.figureStatState(m.figure, ds), selection, ds).statMarks ?? {};
}

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/** The marks of the statistics plot without the entries the records of the page's layers write: by plot type, then key, the looks by series
 *  name. `equalOnly`: only an entry that still has the value the record writes. */
export function ownStatMarks(marks: StatMarksByMode, page: readonly PageLayer[], datasets: readonly Dataset[], equalOnly = false): StatMarksByMode {
  const out = structuredClone(marks);
  const libs = originApplyLibs(); // loaded: only an apply asks
  if (!libs) return out;
  const take = (mine: Record<string, unknown>, key: string, value: unknown) => { if (!equalOnly || same(mine[key], value)) delete mine[key]; };
  for (const m of page) {
    for (const [mode, by] of Object.entries(writtenMarks(m, datasets, libs)) as [keyof StatMarksByMode, object][]) {
      const mine = out[mode] as Record<string, unknown> | undefined;
      if (!mine) continue;
      for (const [key, value] of Object.entries(by)) {
        const looks = key === "seriesLooks" ? (mine[key] as Record<string, unknown> | undefined) : undefined;
        if (!looks) take(mine, key, value);
        else {
          for (const [name, look] of Object.entries(value as object)) take(looks, name, look);
          if (!Object.keys(looks).length) delete mine[key];
        }
      }
      if (!Object.keys(mine).length) delete out[mode];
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
