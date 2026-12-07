// The legends after the first, screen == export, pinned as a SHARED wire fixture (`tests/fixtures/wire/legend_more.json`). Each case states the
// first legend's rows and the legends after it (`PlotView.moreLegends`), what the SCREEN draws (the real `PlotLegend` with its lazy
// `MoreLegends`), the request the Stage's export sends (`text_fonts.legend.more`, the real request builder) and `drawn`: the picture both
// sides must produce (`tests/test_export_legend_more.py` reads the matplotlib legends against it). Regenerate only after a DELIBERATE
// rule change:  LEGEND_MORE_FIXTURE_WRITE=1 npx vitest run src/lib/legendMoreFixture.test.tsx

import { cleanup, render, waitFor } from "@testing-library/react";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeAll, describe, expect, it } from "vitest";

import PlotLegend from "../components/Stage/PlotLegend";
import type { FigureSpec } from "./api/figures";
import type { StoreGet } from "./exportActive";
import { createFigureDocument } from "./figureDocument";
import { buildStageFigureSpec } from "./figureSpecStage";
import type { LegendLook } from "./legendLookRead";
import { loadMarks } from "./marksLoader";
import type { MoreLegend } from "./moreLegends";
import { defaultPlotView, type PlotView } from "./plotview";
import type { Dataset } from "./types";
import { useApp } from "../store/useApp";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "legend_more.json");

const DS: Dataset = {
  id: "d1", name: "more.csv",
  data: { time: [0, 1, 2, 3], values: [[1, 5, 9], [2, 6, 8], [3, 5, 9], [4, 7, 8]], labels: ["A", "B", "C"], units: ["", "", ""], metadata: {} },
};

interface Box { rows: string[]; at: [number, number] | null; title: string | null; frame: { px: number; color: string | null } | null; columns: number[] | null }
interface Drawn { first: string[]; more: Box[] }
interface Case { name: string; first?: LegendLook; more: MoreLegend[]; drawn: Drawn }

const CASES: Case[] = [
  {
    name: "a second legend: its place, title, look and rows in its own order; the first keeps the others",
    first: { hide: [0, 2] },
    more: [{ id: "legend2", at: [0.1, 0.25], title: "Second", look: { frameColor: "#336699", frameWidth: 1.5 }, rows: [2, 0] }],
    drawn: { first: ["B"], more: [{ rows: ["C", "A"], at: [0.1, 0.25], title: "Second", frame: { px: 1.5, color: "#336699" }, columns: null }] },
  },
  {
    name: "a row in both legends",
    more: [{ id: "legend2", at: [0.5, 0.5], rows: [1] }],
    drawn: { first: ["A", "B", "C"], more: [{ rows: ["B"], at: [0.5, 0.5], title: null, frame: null, columns: null }] },
  },
  {
    name: "two further legends, one in two columns",
    first: { hide: [0, 1, 2] },
    more: [
      { id: "legend2", at: [0.05, 0.05], rows: [0, 1, 2], look: { columns: 2 } },
      { id: "legend3", at: [0.6, 0.7], title: "Third", rows: [2] },
    ],
    drawn: {
      first: [],
      more: [
        { rows: ["A", "B", "C"], at: [0.05, 0.05], title: null, frame: null, columns: [2, 1] },
        { rows: ["C"], at: [0.6, 0.7], title: "Third", frame: null, columns: null },
      ],
    },
  },
];

const viewOf = (c: Case): PlotView => ({ ...defaultPlotView(), yKeys: [0, 1, 2], legendLook: c.first, moreLegends: c.more });

function request(c: Case): FigureSpec {
  const view = viewOf(c);
  const document = createFigureDocument({ id: "w1-doc", name: "More", datasetId: "d1", view });
  const get = (() => ({
    ...view, focusedWindowId: "w1", windowsForSave: () => [{ id: "w1", kind: "plot", document }], autoSeriesStyles: false, defaultTrace: "Line",
  })) as unknown as StoreGet;
  return buildStageFigureSpec(get, DS, "more", { fmt: "svg", style: "default", dpi: 100, title: "", xLabel: "", yLabel: "" });
}

const SERIES = ["A", "B", "C"];

/** What the request asks for, as `drawn` (the frame width is points on the wire: points / 0.75 = px). */
function wire(spec: FigureSpec): Drawn {
  const l = (spec.text_fonts?.legend ?? {}) as { hide?: number[]; more?: Record<string, unknown>[] };
  const hide = l.hide ?? [];
  return {
    first: SERIES.filter((_, i) => !hide.includes(i)),
    more: (l.more ?? []).map((m) => ({
      rows: (m.rows as number[]).map((i) => SERIES[i]!),
      at: m.at as [number, number],
      title: (m.title as string | undefined) ?? null,
      frame: m.frame_width !== undefined || m.frame_color ? { px: m.frame_width === undefined ? 1 : Math.round(((m.frame_width as number) / 0.75) * 1000) / 1000, color: (m.frame_color as string | undefined) ?? null } : null,
      columns: m.columns ? colSizes((m.rows as number[]).length, m.columns as number) : null,
    })),
  };
}
const colSizes = (n: number, c: number): number[] => Array.from({ length: Math.min(c, n) }, (_, k) => Math.floor(n / Math.min(c, n)) + (k < n % Math.min(c, n) ? 1 : 0));
const hex = (css: string): string => {
  const m = /rgb\((\d+), (\d+), (\d+)\)/.exec(css);
  return m ? `#${[1, 2, 3].map((i) => Number(m[i]).toString(16).padStart(2, "0")).join("")}` : css;
};

async function screen(c: Case): Promise<Drawn> {
  useApp.setState({ ...viewOf(c), legendPos: "ne", legendXY: null, legendFrameXY: null, legendSize: null, plotTool: "pointer", hiddenChannels: [], seriesLabels: {} } as never);
  const { container } = render(<PlotLegend series={SERIES.map((label) => ({ label, unit: "" }))} plotted={[0, 1, 2]} hidden={[false, false, false]} />);
  await waitFor(() => expect(container.querySelectorAll(".qzk-more-legend")).toHaveLength(c.more.length));
  const first = container.querySelector(".qzk-legend:not(.qzk-more-legend)");
  return {
    first: [...(first?.querySelectorAll(".qzk-legend-label") ?? [])].map((e) => e.textContent ?? ""),
    more: [...container.querySelectorAll<HTMLElement>(".qzk-more-legend")].map((box) => {
      const left = /\* (-?[\d.]+)\)/.exec(box.style.left)?.[1];
      const top = /\* (-?[\d.]+)\)/.exec(box.style.top)?.[1];
      const cols = [...box.querySelectorAll(".qzk-legend-col")].map((col) => col.querySelectorAll(".it").length);
      return {
        rows: [...box.querySelectorAll(".qzk-legend-label")].map((e) => e.textContent ?? ""),
        at: left && top ? ([Number(left), Number(top)] as [number, number]) : null,
        title: box.querySelector(".qzk-legend-title")?.textContent ?? null,
        frame: box.style.borderWidth ? { px: parseFloat(box.style.borderWidth), color: box.style.borderColor ? hex(box.style.borderColor) : null } : null,
        columns: cols.length ? cols : null,
      };
    }),
  };
}

beforeAll(async () => { await loadMarks(); });
afterEach(cleanup);

describe("the legends after the first, screen == export", () => {
  it.each(CASES)("screen: $name", async (c) => {
    expect(await screen(c)).toEqual(c.drawn);
  });

  it.each(CASES)("request: $name", (c) => {
    expect(wire(request(c))).toEqual(c.drawn);
  });

  it("a plot with one legend sends no `more` and draws no second box", async () => {
    const plain: Case = { name: "none", more: [], drawn: { first: SERIES, more: [] } };
    expect(request(plain).text_fonts).toBeUndefined();
    expect(await screen(plain)).toEqual(plain.drawn);
  });

  it("matches the committed fixture the backend half reads", () => {
    const now = { cases: CASES.map((c) => ({ name: c.name, request: request(c), drawn: c.drawn })) };
    if (process.env.LEGEND_MORE_FIXTURE_WRITE) writeFileSync(FIXTURE, `${JSON.stringify(now, null, 2)}\n`, "utf8");
    expect(JSON.parse(readFileSync(FIXTURE, "utf8"))).toEqual(JSON.parse(JSON.stringify(now)));
  });
});
