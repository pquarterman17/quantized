// An axis title Origin hides is drawn as NO title, on screen and in the export (F-330 to F-334),
// pinned as a SHARED wire fixture (`tests/fixtures/wire/hidden_axis_titles.json`).
//
// The importer proves, per axis, that Origin hides the title and the apply stores `BLANK_TITLE` (one space) where
// the title string goes. Each case states what the canvas draws for that view (the REAL `buildOpts` over the plotted
// channels: "" = no title, a string = that title, "auto" = the column-derived label Origin does not draw for a hidden
// title but the plot draws for an unproven one); the request half runs the REAL Export figure command with the dialog
// answered by its own defaults (the user pressing Export) and records the request it sends; the backend half
// (`tests/test_export_hidden_axis_titles.py`) asserts matplotlib draws the same.
//
// Regenerate only after a DELIBERATE rule change:
//   HIDDEN_AXIS_TITLES_FIXTURE_WRITE=1 npx vitest run src/lib/hiddenAxisTitlesFixture.test.ts

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { askParams } from "../components/overlays/ParamDialog";
import { useApp } from "../store/useApp";
import { exportFigure } from "./api/figures";
import type { FigureSpec } from "./api/figures";
import { runExportFigureCommand } from "./exportFigureCommand";
import { buildColumns, effectiveChannels } from "./plotdata";
import { defaultPlotView, type PlotView } from "./plotview";
import { BLANK_TITLE } from "./sharedAxisTitle";
import type { Dataset } from "./types";
import { buildOpts } from "./uplotOpts";

vi.mock("./api/figures", () => ({ exportFigure: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../components/overlays/ParamDialog", () => ({ askParams: vi.fn() }));

const FIXTURE = join(
  dirname(fileURLToPath(import.meta.url)),
  "..", "..", "..", "tests", "fixtures", "wire", "hidden_axis_titles.json",
);

const DS: Dataset = {
  id: "d1",
  name: "scan.dat",
  data: {
    time: [0, 1, 2, 3],
    values: [[1, 50], [2, 60], [3, 55], [4, 70]],
    labels: ["M", "T"],
    units: ["emu", "K"],
    metadata: {},
  },
};

type Shown = string; // "" none, "auto" the data-derived label, else the title text
interface Case {
  name: string;
  view: Partial<PlotView>;
  /** What the canvas draws per axis title. */
  shown: { x: Shown; y: Shown; y2?: Shown };
}

const CASES: Case[] = [
  {
    name: "Origin hides both titles",
    view: { yKeys: [0], xAxisLabel: BLANK_TITLE, yAxisLabel: BLANK_TITLE },
    shown: { x: "", y: "" },
  },
  {
    name: "unproven: the data-derived labels",
    view: { yKeys: [0] },
    shown: { x: "auto", y: "auto" },
  },
  {
    name: "a title typed over a hidden one is drawn",
    view: { yKeys: [0], xAxisLabel: "Field (T)", yAxisLabel: "Moment" },
    shown: { x: "Field (T)", y: "Moment" },
  },
  {
    name: "double Y: the right title hidden, the left shown",
    view: { yKeys: [0, 1], y2Keys: [1], yAxisLabel: "Moment", y2AxisLabel: BLANK_TITLE },
    shown: { x: "auto", y: "Moment", y2: "" },
  },
];

/** What the canvas draws per axis: real `buildOpts`, labels read back from its axes (x, y, y2 in order). */
function screen(c: Case): Record<string, string> {
  const view = { ...defaultPlotView(), ...c.view };
  const channels = effectiveChannels(DS.data, view.yKeys, view.xKey, undefined, view.seriesOrder);
  const payload = buildColumns(DS.data, view.y2Keys, view.xKey, channels);
  const opts = buildOpts(payload, {
    width: 600, height: 400, xScale: "linear", yScale: "linear", tool: "cursor", onReadout: () => {},
    plotted: channels, fontSize: 12,
    xAxisLabel: view.xAxisLabel, yAxisLabel: view.yAxisLabel, y2AxisLabel: view.y2AxisLabel,
  });
  const text = (i: number): string => {
    const label = opts.axes?.[i]?.label;
    return typeof label === "string" ? label : "";
  };
  return { x: text(0), y: text(1), ...(view.y2Keys?.length ? { y2: text(2) } : {}) };
}

/** The request the REAL Export figure command sends, the dialog answered by its own defaults. */
async function request(c: Case): Promise<FigureSpec> {
  vi.mocked(askParams).mockImplementationOnce(
    async (_title, fields) => Object.fromEntries(fields.map((f) => [f.key, f.default])),
  );
  useApp.setState({ ...defaultPlotView(), datasets: [DS], activeId: "d1", ...c.view });
  await runExportFigureCommand(useApp.getState);
  return JSON.parse(JSON.stringify(vi.mocked(exportFigure).mock.calls.at(-1)?.[0]));
}

describe("hidden axis titles: screen == export (shared wire fixture)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("pins the canvas and the request of every case", async () => {
    const built = [];
    for (const c of CASES) built.push({ name: c.name, shown: c.shown, request: await request(c) });
    if (process.env.HIDDEN_AXIS_TITLES_FIXTURE_WRITE) {
      writeFileSync(FIXTURE, `${JSON.stringify({
        about: "An axis title Origin hides (BLANK_TITLE, one space) draws no title on screen and in the export. `shown` = what the canvas draws per axis title (\"\" none, \"auto\" the data-derived label); `request` = what the real Export figure command sends. Legs: frontend/src/lib/hiddenAxisTitlesFixture.test.ts and tests/test_export_hidden_axis_titles.py.",
        cases: built,
      }, null, 2)}\n`);
    }
    const fixture = JSON.parse(readFileSync(FIXTURE, "utf8")) as { cases: typeof built };
    expect(fixture.cases).toEqual(built);
  });

  it.each(CASES.map((c) => [c.name, c] as const))("%s: the canvas draws what the case says", (_name, c) => {
    const drawn = screen(c);
    for (const axis of ["x", "y", "y2"] as const) {
      const want = c.shown[axis];
      if (want === undefined) continue;
      if (want === "auto") expect(drawn[axis], axis).not.toBe("");
      else expect(drawn[axis], axis).toBe(want);
    }
  });
});
