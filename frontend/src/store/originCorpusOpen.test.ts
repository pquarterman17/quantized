// Every page of the local Origin corpus, opened from each of its layers through the real store (realdata: runs only under
// `tests/test_origin_app_open_corpus.py`, which dumps the imports into QZ_ORIGIN_DUMP). Layers on one frame are one plot
// or one panel to Origin: they show the same series whichever is opened. A layer split over two Y scales
// (`second_y_pair`) is held curve by curve, from either half: the curve is drawn, and the axis the STORE draws it on
// has the limits of the half that holds it.

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { buildOriginFigureEntries } from "../lib/originFigureEntries";
import type { OriginFigureEntry } from "../lib/originFigures";
import { otherHalf } from "../lib/originPanelPairs";
import { framesCoincide } from "../lib/originPanels";
import { defaultPlotView } from "../lib/plotview";
import type { Dataset, DataStruct, OriginFigure } from "../lib/types";
import { loadOriginApplyLibs } from "./originApplyLibs";
import { useApp } from "./useApp";

vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));

const DUMPS = process.env.QZ_ORIGIN_DUMP;

/** One drawn series: which side it is on, its points, and the limits of its axis (lowest first). */
interface Series { text: string; xs: number[]; ys: number[]; lim: string }
const ends = (lim: unknown): string => (Array.isArray(lim) ? [...(lim as number[])].sort((a, b) => a - b).join("..") : "auto");

function series(d: Dataset, xKey: number | null, ch: number, side: string, lim: unknown, range?: { from: number; to: number }): Series | null {
  const points = d.data.time.map((t, i) => [xKey == null ? t : d.data.values[i][xKey], d.data.values[i][ch], i] as const)
    .filter(([x, y, i]) => Number.isFinite(x) && Number.isFinite(y) && (!range || (i >= range.from && i <= range.to)));
  return points.length ? { text: `${side}:${JSON.stringify(points.map(([x, y]) => [x, y]))}`, xs: points.map((p) => p[0] as number), ys: points.map((p) => p[1] as number), lim: ends(lim) } : null;
}

/** The series the app draws after opening `id`, sorted; `panels` when it composed a page. */
function opened(datasets: Dataset[], figures: OriginFigureEntry[], id: string): { panels: boolean; drawn: string[]; all: Series[] } {
  useApp.setState({ ...defaultPlotView(), datasets, originFigures: figures, activeId: null, composition: null, history: [], future: [], macroSteps: [] });
  useApp.getState().applyOriginFigure(id);
  const s = useApp.getState();
  const of = (dsId: string | null) => s.datasets.find((d) => d.id === dsId);
  const result = (panels: boolean, found: (Series | null)[]) => {
    const all = found.filter((x): x is Series => !!x);
    return { panels, all, drawn: all.map((x) => x.text).sort() };
  };
  if (s.composition?.kind === "spatial") {
    return result(true, s.composition.panels.flatMap((p) => {
      const d = of(p.datasetId);
      return d ? p.yKeys.map((k) => (p.y2Keys?.includes(k) ? series(d, p.xKey, k, "right", p.y2Lim) : series(d, p.xKey, k, "left", p.yLim))) : [];
    }));
  }
  const d = of(s.activeId);
  if (!d) return result(false, []);
  return result(false, (s.yKeys ?? []).map((k) => {
    const n = s.yAxisOf?.[k];
    const [side, lim] = n ? [`y${n}`, s.yAxes?.[n - 3]?.lim] : s.y2Keys?.includes(k) ? ["right", s.y2Lim] : ["left", s.yLim];
    return series(d, s.xKey, k, side, lim, s.rowRange);
  }));
}

/** The curves of a layer that have something to draw (an empty worksheet column is not a lost curve), each with the stamp of
 *  its Y column: the dump numbers a cell `book * 1e6 + (column + 1) * 1e3 + row`. */
function curvesOf(e: OriginFigureEntry, books: Dataset[]): { name: string; from: number; xFrom: number | null }[] {
  return (e.figure.curves ?? []).flatMap((c) => {
    const i = books.findIndex((d) => d.data.metadata?.origin_book === c.book);
    const at = (books[i]?.data.metadata?.origin_column_names as string[] | undefined)?.indexOf(c.y) ?? -1;
    if (at < 0 || !books[i].data.values.some((row) => Number.isFinite(row[at]))) return [];
    // its X column's stamp: the time column is column 0; row-number X and a column the book does not hold are not stamped
    const meta = books[i].data.metadata ?? {};
    const xAt = c.x === meta.x_column_name ? 0 : ((meta.origin_column_names as string[] | undefined)?.indexOf(c.x ?? "") ?? -1) + 1;
    const xFrom = (c as { xRows?: boolean }).xRows || !c.x || (xAt === 0 && c.x !== meta.x_column_name) ? null : i * 1_000_000 + xAt * 1_000;
    return [{ name: `${c.book}.${c.y}`, from: i * 1_000_000 + (at + 1) * 1_000, xFrom }];
  });
}

/** Every curve of the split layer (`e` and `half`) that the view opened from `e` lacks or draws on another scale. */
function splitFaults(e: OriginFigureEntry, half: OriginFigureEntry, books: Dataset[], all: Series[]): { checked: number; xChecked: number; faults: string[] } {
  const faults: string[] = [];
  let checked = 0;
  let xChecked = 0;
  for (const holder of [e, half]) {
    const want = ends([holder.figure.y_from, holder.figure.y_to]);
    for (const curve of curvesOf(holder, books)) {
      checked += 1;
      const found = all.filter((s) => s.ys.every((y) => y >= curve.from && y < curve.from + 1_000));
      if (!found.length) faults.push(`opened from layer ${e.figure.layer}: ${curve.name} is not drawn`);
      else if (!found.some((s) => s.lim === want)) faults.push(`opened from layer ${e.figure.layer}: ${curve.name} is on ${found[0].lim}, its scale is ${want}`);
      else if (curve.xFrom != null && !found.some((s) => s.lim === want && s.xs.every((x) => x >= curve.xFrom! && x < curve.xFrom! + 1_000))) faults.push(`opened from layer ${e.figure.layer}: ${curve.name} is not against its own X column`);
      if (curve.xFrom != null) xChecked += 1;
    }
  }
  return { checked, xChecked, faults };
}

describe.skipIf(!DUMPS)("the corpus, opened layer by layer", () => {
  beforeAll(async () => {
    await loadOriginApplyLibs();
  });

  it("stacked layers open alike, and a split layer keeps every curve", () => {
    const faults: string[] = [];
    const census: Record<string, string[]> = {};
    const counts = { pages: 0, splitHalves: 0, curves: 0, curvesOnOwnX: 0 };
    for (const file of readdirSync(DUMPS!).filter((f) => f.endsWith(".json") && f !== "census.json" && f !== "counts.json").sort()) {
      const dump = JSON.parse(readFileSync(join(DUMPS!, file), "utf8")) as { figures: OriginFigure[]; books: DataStruct[] };
      const datasets: Dataset[] = dump.books.map((data, i) => ({ id: `b${i}`, name: `S:${String(data.metadata?.origin_book ?? i)}`, data }));
      const figures = buildOriginFigureEntries("S", dump.figures, datasets);
      const pages = new Map<string, OriginFigureEntry[]>();
      for (const f of figures) pages.set(f.figure.name ?? "", [...(pages.get(f.figure.name ?? "") ?? []), f]);
      for (const [name, layers] of pages) {
        if (layers.length < 2) continue;
        counts.pages += 1;
        const got = new Map(layers.map((e) => [e.id, opened(datasets, figures, e.id)] as const));
        for (const e of layers) census[`${file}|${name}|${e.figure.layer ?? 1}`] = got.get(e.id)!.drawn;
        const same = (a: OriginFigureEntry, b: OriginFigureEntry) => JSON.stringify(got.get(a.id)!.drawn) === JSON.stringify(got.get(b.id)!.drawn);
        for (const [i, a] of layers.entries()) {
          const half = otherHalf(a, figures);
          if (half && !same(a, half)) faults.push(`${file} ${name}: halves ${a.figure.layer} and ${half.figure.layer} draw ${got.get(a.id)!.drawn.length} and ${got.get(half.id)!.drawn.length}`);
          if (half) {
            const held = splitFaults(a, half, datasets, got.get(a.id)!.all);
            counts.splitHalves += 1;
            counts.curves += held.checked;
            counts.curvesOnOwnX += held.xChecked;
            faults.push(...held.faults.map((f) => `${file} ${name}: ${f}`));
          }
          for (const b of layers.slice(i + 1)) {
            // a layer with no curves of its own has nothing to open
            if (!a.figure.curves?.length || !b.figure.curves?.length || !a.figure.frame || !b.figure.frame || !framesCoincide(a.figure.frame, b.figure.frame)) continue;
            if (!same(a, b)) faults.push(`${file} ${name}: stacked layers ${a.figure.layer} and ${b.figure.layer} draw ${got.get(a.id)!.drawn.length} and ${got.get(b.id)!.drawn.length} (panels ${got.get(a.id)!.panels}/${got.get(b.id)!.panels})`);
          }
        }
      }
    }
    writeFileSync(join(DUMPS!, "census.json"), JSON.stringify(census), "utf8");
    writeFileSync(join(DUMPS!, "counts.json"), JSON.stringify(counts), "utf8");
    writeFileSync(join(DUMPS!, "faults.txt"), faults.join("\n"), "utf8");
    expect(faults).toEqual([]);
    for (const n of Object.values(counts)) expect(n).toBeGreaterThan(0); // an empty or split-free dump proves nothing
  }, 600_000);
});
