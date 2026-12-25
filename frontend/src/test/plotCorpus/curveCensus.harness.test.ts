// The app half of the curve census: what the app draws, on screen and in the export request, for every page of the local Origin
// corpus. Skipped unless `tools/plot_corpus/curve_census.py` sets QZ_CURVE_CENSUS (a folder of `write_dumps` imports, every cell
// a number naming its book, column and row). Each page is opened through the real store from its first layer, as the Library
// does, and once more from each further layer. One JSON per dump goes to `<folder>/app/`; the Python side judges it.

import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";

import { topForward } from "../../lib/axisTop";
import { effectiveChannels } from "../../lib/plotdata";
import { runExportSpatialPageCommand } from "../../lib/exportPageCommand";
import { buildStageFigureSpec } from "../../lib/figureSpecStage";
import { omittedCurveLines } from "../../lib/originCurveOmissions";
import { buildOriginFigureEntries } from "../../lib/originFigureEntries";
import type { OriginFigureEntry } from "../../lib/originFigures";
import { framesCoincide } from "../../lib/originPanels";
import { defaultPlotView } from "../../lib/plotview";
import type { Dataset, DataStruct, OriginFigure } from "../../lib/types";
import { loadOriginApplyLibs } from "../../store/originApplyLibs";
import { useToasts } from "../../store/toasts";
import { useApp } from "../../store/useApp";

const got = vi.hoisted(() => ({ page: null as unknown }));
vi.mock("../../components/overlays/ConfirmDialog", () => ({ askConfirm: vi.fn() }));
vi.mock("../../components/overlays/ParamDialog", () => ({
  askParams: async (_title: string, fields: { key: string; default?: unknown }[]) => Object.fromEntries(fields.map((f) => [f.key, f.default ?? ""])),
}));
vi.mock("../../lib/api", async (orig) => ({ ...(await orig<object>()), exportFigurePage: async (body: unknown) => { got.page = body; } }));

const DUMPS = process.env.QZ_CURVE_CENSUS;
const [SHARD, OF] = (process.env.QZ_CURVE_CENSUS_SHARD ?? "0/1").split("/").map(Number);

/** One drawn curve: its first drawn point (a stamp) and the X and Y limits it is drawn in. `cx` / `cy`: the column stamps. */
interface Drawn { panel: number; cx: number | null; cy: number | null; n: number; side: string; xLim: unknown; yLim: unknown; err?: boolean; mapped?: boolean; caption?: string }
interface Wire { time: (number | null)[]; values: (number | null)[][] }

/** The one column every finite value of `cells` comes from (book * 1e10 + column * 1e6), or null when they are not one column's. */
function columnOf(cells: (number | null | undefined)[]): number | null {
  const at = new Set(cells.filter((v): v is number => Number.isFinite(v)).map((v) => Math.floor(v / 1e6) * 1e6));
  return at.size === 1 && cells.every((v) => v == null || !Number.isFinite(v) || Number.isInteger(v)) ? [...at][0] : null;
}

function curve(d: Wire, xKey: number | null | undefined, ch: number, rest: Omit<Drawn, "cx" | "cy" | "n">, map?: [number, number]): Drawn {
  const back = (v: number | null) => (map && v != null ? Math.round((v - map[1]) / map[0]) : v); // a hosted layer's Y, off its host's scale
  const pts = d.time.map((t, i) => [xKey == null ? t : d.values[i]?.[xKey], back(d.values[i]?.[ch] ?? null)] as const).filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y));
  const cx = columnOf(pts.map((p) => p[0]));
  // a curve on the top X axis is stored on the bottom one: read its X back through the axis the reader sees
  const top = cx == null && pts.length ? useApp.getState().xFmt.top : undefined;
  const topX = top?.kind === "linear" ? columnOf(pts.map((p) => Math.round(topForward(top, p[0]!)))) : null;
  return { ...rest, ...(map || topX != null ? { mapped: true } : {}), cx: cx ?? topX, cy: columnOf(pts.map((p) => p[1])), n: pts.length };
}

const hostedOf = (d: DataStruct): Record<number, [number, number]> => (d.metadata?.origin_overlay_hosted ?? {}) as Record<number, [number, number]>;

/** The error columns whose curve is drawn. */
const barsOf = (drawn: readonly number[], keys: Record<number, number> | undefined, errors: readonly { channel: number; target: number }[] | undefined): number[] =>
  [...new Set([...Object.entries(keys ?? {}).filter(([k]) => drawn.includes(Number(k))).map(([, e]) => e), ...(errors ?? []).filter((e) => e.target < 0 || drawn.includes(e.target)).map((e) => e.channel)])];

/** The curves on screen now, from the store. */
function onScreen(): { kind: string; drawn: Drawn[]; panels: unknown[] } {
  const s = useApp.getState();
  const of = (id: string | null) => s.datasets.find((d) => d.id === id);
  if (s.composition?.kind === "spatial") {
    const drawn = s.composition.panels.flatMap((p, panel) => {
      const d = of(p.datasetId)?.data;
      if (!d) return [];
      const errs = barsOf(p.yKeys, p.errKeys, p.errors);
      const at = (ch: number, err = false): Drawn => curve(d as Wire, p.xKey, ch, { panel, side: p.y2Keys?.includes(ch) ? "y2" : "y", xLim: p.xLim, yLim: p.y2Keys?.includes(ch) ? p.y2Lim : p.yLim, ...(err ? { err } : {}), caption: p.seriesLabels?.[ch] }, hostedOf(d)[ch]);
      return [...p.yKeys.filter((k) => !p.hiddenChannels?.includes(k)).map((k) => at(k)), ...errs.map((k) => at(k, true))];
    });
    const rects = s.composition.panels.map((p) => ({ layers: p.sourceFigureIds, rect: p.pageRect ?? p.frameRect ?? null, inset: p.inset ?? null, note: p.emptyNote ?? null, stat: p.stat?.picks ?? null, fmt: p.fmt }));
    return { kind: "panels", drawn, panels: rects };
  }
  const ds = of(s.activeId);
  if (!ds) return { kind: "nothing", drawn: [], panels: [] };
  const win = s.plotWindows.find((w) => w.id === s.focusedWindowId);
  const keys = effectiveChannels(ds.data, s.yKeys, s.xKey, ds.channelRoles, s.seriesOrder).filter((k) => !s.hiddenChannels.includes(k));
  const errs = barsOf(keys, s.errKeys, win?.kind === "plot" ? win.document?.bindings.errors : []);
  const at = (ch: number, err = false): Drawn => {
    const n = s.yAxisOf?.[ch];
    const [side, yLim] = n ? [`y${n}`, s.yAxes?.[n - 3]?.lim] : s.y2Keys?.includes(ch) ? ["y2", s.y2Lim] : ["y", s.yLim];
    return curve(ds.data as Wire, s.xKey, ch, { panel: 0, side, xLim: s.xLim, yLim, ...(err ? { err } : {}), caption: s.seriesLabels?.[ch] }, hostedOf(ds.data)[ch]);
  };
  const kind = s.statMode ? "stat" : s.stageTab === "map" ? "map" : s.polarMode ? "polar" : "plot";
  return { kind, drawn: [...keys.map((k) => at(k)), ...errs.map((k) => at(k, true))], panels: kind === "stat" ? [{ stat: s.statPicks, book: ds.data.metadata?.origin_book }] : [] };
}

/** The curves of a figure request (the page's panels, or the one plot). */
interface Spec { y_axes?: { keys: number[]; lim?: unknown }[]; dataset: Wire & DataStruct; x_key?: number | null; y_keys?: number[] | null; y2_keys?: number[]; overrides?: { x_lim?: unknown; y_lim?: unknown; y2_lim?: unknown }; error_spans?: ({ x?: Side; y?: Side } | null)[] }
type Side = { plus?: (number | null)[] | null; minus?: (number | null)[] | null } | null;
const pair = (s: Side | undefined): (number | null)[][] => (s ? [s.plus, s.minus].filter((v): v is (number | null)[] => !!v) : []);
function ofSpec(f: Spec, panel: number): Drawn[] {
  const bars = (f.error_spans ?? []).flatMap((s, i) => [...pair(s?.x), ...pair(s?.y)].map((cells): Drawn => {
    const stamps = cells.filter((v): v is number => Number.isFinite(v));
    return { panel, cx: null, cy: columnOf(stamps), n: stamps.length, side: f.y2_keys?.includes((f.y_keys ?? [])[i]) ? "y2" : "y", xLim: null, yLim: null, err: true };
  }));
  return [...bars, ...(f.y_keys ?? []).map((ch) => {
    const y2 = !!f.y2_keys?.includes(ch);
    const n = (f.y_axes ?? []).findIndex((a) => a.keys.includes(ch));
    return curve(f.dataset, f.x_key, ch, { panel, side: n >= 0 ? `y${n + 3}` : y2 ? "y2" : "y", xLim: f.overrides?.x_lim, yLim: n >= 0 ? f.y_axes![n].lim : y2 ? f.overrides?.y2_lim : f.overrides?.y_lim }, hostedOf(f.dataset)[ch]);
  })];
}

async function exported(kind: string): Promise<{ drawn: Drawn[]; rects?: unknown[]; refused?: string }> {
  if (kind === "panels") {
    got.page = null;
    useToasts.setState({ toasts: [] });
    await runExportSpatialPageCommand(useApp.getState, { figure: true });
    const page = got.page as { panels: { figure: Spec; page_rect?: number[]; stat?: unknown }[] } | null;
    if (!page) return { drawn: [], refused: useToasts.getState().toasts.map((t) => t.msg).join(" | ") };
    return { drawn: page.panels.flatMap((p, i) => (p.stat ? [] : ofSpec(p.figure, i))), rects: page.panels.map((p) => p.page_rect ?? null) };
  }
  const s = useApp.getState();
  const ds = s.datasets.find((d) => d.id === s.activeId);
  if (kind !== "plot" || !ds) return { drawn: [], refused: `not an XY plot (${kind})` };
  return { drawn: ofSpec(buildStageFigureSpec(useApp.getState, ds, "census", { fmt: "png", style: "default", dpi: 100, title: "" }) as unknown as Spec, 0) };
}

async function openedFrom(datasets: Dataset[], figures: OriginFigureEntry[], id: string, withExport: boolean): Promise<unknown> {
  useApp.setState({ ...defaultPlotView(), datasets, originFigures: figures, activeId: null, composition: null, history: [], future: [], macroSteps: [], errKeys: {}, statMode: false, stageTab: "plot" });
  useToasts.setState({ toasts: [] });
  try {
    useApp.getState().applyOriginFigure(id);
    const screen = onScreen();
    const said = useToasts.getState().toasts.map((t) => t.msg);
    const file = withExport ? await exported(screen.kind).catch((e: unknown) => ({ drawn: [], refused: `threw ${String(e)}` })) : undefined;
    return { ...screen, said, export: file };
  } catch (e) {
    return { kind: "threw", drawn: [], panels: [], said: [String(e)] };
  }
}

describe.skipIf(!DUMPS)("the corpus, curve by curve", () => {
  beforeAll(async () => {
    await loadOriginApplyLibs();
  });

  it("writes what every page draws", { timeout: 3_000_000 }, async () => {
    mkdirSync(join(DUMPS!, "app"), { recursive: true });
    const files = readdirSync(DUMPS!).filter((f) => /^\d{4}-.*\.json$/.test(f)).sort().filter((_, i) => i % OF === SHARD);
    for (const file of files) {
      const dump = JSON.parse(readFileSync(join(DUMPS!, file), "utf8")) as { figures: OriginFigure[]; books: DataStruct[]; path?: string; twins?: unknown };
      const datasets: Dataset[] = dump.books.map((data, i) => ({ id: `b${i}`, name: `S:${String(data.metadata?.origin_book ?? i)}`, data }));
      const books = dump.books.map((b) => ({ book: b.metadata?.origin_book, sheet: b.metadata?.origin_sheet_name, x: b.metadata?.x_column_name, cols: b.metadata?.origin_column_names }));
      const figures = buildOriginFigureEntries("S", dump.figures, datasets);
      const pages: unknown[] = [];
      for (const name of new Set(figures.map((f) => f.figure.name ?? ""))) {
        const layers = figures.filter((f) => (f.figure.name ?? "") === name);
        const opened: Record<string, unknown> = {};
        for (const [i, e] of layers.entries()) opened[String(e.figure.layer ?? 1)] = await openedFrom(datasets, figures, e.id, i === 0);
        pages.push({
          name,
          first: layers[0].figure.layer ?? 1,
          layers: layers.map((e) => ({
            id: e.id,
            layer: e.figure.layer ?? 1,
            frame: e.figure.frame ?? null,
            over: layers.filter((o) => o !== e && !!o.figure.frame && !!e.figure.frame && framesCoincide(o.figure.frame, e.figure.frame)).map((o) => o.figure.layer ?? 1),
            lims: [e.figure.x_from, e.figure.x_to, e.figure.y_from, e.figure.y_to, e.figure.x_log, e.figure.y_log],
            curves: e.figure.curves ?? [],
            special: Object.keys(e.figure).filter((k) => ["map", "ternary", "pie", "stat_layer", "bar_categories", "coordinates", "row_range", "second_y_pair", "off_page", "data_marks"].includes(k) && (e.figure as unknown as Record<string, unknown>)[k]),
            left: (e.figure as unknown as Record<string, unknown>).curve_sheet_omitted ?? [],
            leftLines: omittedCurveLines(e.figure),
            keys: (e.figure as unknown as Record<string, unknown>).tick_labels_hidden ?? null,
          })),
          opened,
        });
      }
      writeFileSync(join(DUMPS!, "app", file), JSON.stringify({ path: dump.path, twins: dump.twins, books, pages }), "utf8");
    }
    expect(files.length).toBeGreaterThan(0);
  });
});
