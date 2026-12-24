// Every page of the local Origin corpus, opened from each of its layers through the real store (realdata: runs only under
// `tests/test_origin_app_open_corpus.py`, which dumps the imports into QZ_ORIGIN_DUMP). Layers on one frame are one plot
// or one panel to Origin: they show the same series whichever is opened, and a layer split over two Y scales
// (`second_y_pair`) keeps every curve from either half.

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { buildOriginFigureEntries } from "../lib/originFigureEntries";
import { otherHalf, type OriginFigureEntry } from "../lib/originFigures";
import { overlayYnColumns } from "../lib/originMultiYLayers";
import { framesCoincide } from "../lib/originPanels";
import { defaultPlotView } from "../lib/plotview";
import type { Dataset, DataStruct, OriginFigure } from "../lib/types";
import { loadOriginApplyLibs } from "./originApplyLibs";
import { useApp } from "./useApp";

vi.mock("../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));

const DUMPS = process.env.QZ_ORIGIN_DUMP;

/** One drawn series: which side it is on, and its points. */
function series(d: Dataset, xKey: number | null, ch: number, side: string, range?: { from: number; to: number }): string {
  const points = d.data.time.map((t, i) => [xKey == null ? t : d.data.values[i][xKey], d.data.values[i][ch], i] as const)
    .filter(([x, y, i]) => Number.isFinite(x) && Number.isFinite(y) && (!range || (i >= range.from && i <= range.to)));
  return points.length ? `${side}:${JSON.stringify(points.map(([x, y]) => [x, y]))}` : "";
}

/** The curves of a layer that have something to draw: an empty worksheet column is not a lost curve. */
function withData(e: OriginFigureEntry, books: Dataset[]): number {
  return (e.figure.curves ?? []).filter((c) => {
    const data = books.find((d) => d.data.metadata?.origin_book === c.book)?.data;
    const at = (data?.metadata?.origin_column_names as string[] | undefined)?.indexOf(c.y) ?? -1;
    return at < 0 || data!.values.some((row) => Number.isFinite(row[at]));
  }).length;
}

/** The series the app draws after opening `id`, sorted; `panels` when it composed a page. */
function opened(datasets: Dataset[], figures: OriginFigureEntry[], id: string): { panels: boolean; drawn: string[] } {
  useApp.setState({ ...defaultPlotView(), datasets, originFigures: figures, activeId: null, composition: null, history: [], future: [], macroSteps: [] });
  useApp.getState().applyOriginFigure(id);
  const s = useApp.getState();
  const of = (dsId: string | null) => s.datasets.find((d) => d.id === dsId);
  if (s.composition?.kind === "spatial") {
    const drawn = s.composition.panels.flatMap((p) => {
      const d = of(p.datasetId);
      return d ? p.yKeys.map((k) => series(d, p.xKey, k, p.y2Keys?.includes(k) ? "right" : "left")) : [];
    });
    return { panels: true, drawn: drawn.filter(Boolean).sort() };
  }
  const d = of(s.activeId);
  if (!d) return { panels: false, drawn: [] };
  const yn = new Map(overlayYnColumns(d.data).flatMap(([n, cols]) => cols.map((c) => [c, `y${n}`] as const)));
  const drawn = (s.yKeys ?? []).map((k) => series(d, s.xKey, k, yn.get(k) ?? (s.y2Keys?.includes(k) ? "right" : "left"), s.rowRange));
  return { panels: false, drawn: drawn.filter(Boolean).sort() };
}

describe.skipIf(!DUMPS)("the corpus, opened layer by layer", () => {
  beforeAll(async () => {
    await loadOriginApplyLibs();
  });

  it("stacked layers open alike, and a split layer keeps every curve", () => {
    const faults: string[] = [];
    const census: Record<string, string[]> = {};
    for (const file of readdirSync(DUMPS!).filter((f) => f.endsWith(".json") && f !== "census.json").sort()) {
      const dump = JSON.parse(readFileSync(join(DUMPS!, file), "utf8")) as { figures: OriginFigure[]; books: DataStruct[] };
      const datasets: Dataset[] = dump.books.map((data, i) => ({ id: `b${i}`, name: `S:${String(data.metadata?.origin_book ?? i)}`, data }));
      const figures = buildOriginFigureEntries("S", dump.figures, datasets);
      const pages = new Map<string, OriginFigureEntry[]>();
      for (const f of figures) pages.set(f.figure.name ?? "", [...(pages.get(f.figure.name ?? "") ?? []), f]);
      for (const [name, layers] of pages) {
        if (layers.length < 2) continue;
        const got = new Map(layers.map((e) => [e.id, opened(datasets, figures, e.id)] as const));
        for (const e of layers) census[`${file}|${name}|${e.figure.layer ?? 1}`] = got.get(e.id)!.drawn;
        const same = (a: OriginFigureEntry, b: OriginFigureEntry) => JSON.stringify(got.get(a.id)!.drawn) === JSON.stringify(got.get(b.id)!.drawn);
        for (const [i, a] of layers.entries()) {
          const half = otherHalf(a, figures);
          if (half && !same(a, half)) faults.push(`${file} ${name}: halves ${a.figure.layer} and ${half.figure.layer} draw ${got.get(a.id)!.drawn.length} and ${got.get(half.id)!.drawn.length}`);
          if (half && got.get(a.id)!.drawn.length < withData(a, datasets) + withData(half, datasets)) faults.push(`${file} ${name}: layer ${a.figure.layer} draws ${got.get(a.id)!.drawn.length}, the split layer has ${withData(a, datasets) + withData(half, datasets)}`);
          for (const b of layers.slice(i + 1)) {
            // a layer with no curves of its own has nothing to open
            if (!a.figure.curves?.length || !b.figure.curves?.length || !a.figure.frame || !b.figure.frame || !framesCoincide(a.figure.frame, b.figure.frame)) continue;
            if (!same(a, b)) faults.push(`${file} ${name}: stacked layers ${a.figure.layer} and ${b.figure.layer} draw ${got.get(a.id)!.drawn.length} and ${got.get(b.id)!.drawn.length} (panels ${got.get(a.id)!.panels}/${got.get(b.id)!.panels})`);
          }
        }
      }
    }
    writeFileSync(join(DUMPS!, "census.json"), JSON.stringify(census), "utf8");
    writeFileSync(join(DUMPS!, "faults.txt"), faults.join("\n"), "utf8");
    expect(faults).toEqual([]);
  }, 600_000);
});
