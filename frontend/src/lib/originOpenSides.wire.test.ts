// The open sides of an imported double-Y Origin graph, from the import to the export (F-1527), as a SHARED wire fixture
// (`tests/fixtures/wire/origin_open_sides.json`): the graph is applied, both axes are edited through the Axis popup's
// commit, and the box on screen, the export request and the same pair as one panel of a page all have the sides Origin
// draws. `tests/test_calc_figure_side_owner.py` draws the requests of the fixture and reads the sides off the picture.
//
// Regenerate only after a DELIBERATE rule change:
//   OPEN_SIDES_FIXTURE_WRITE=1 npx vitest run src/lib/originOpenSides.wire.test.ts

import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";

import { loadOriginApplyLibs } from "../store/originApplyLibs";
import { useApp } from "../store/useApp";
import { commitAxisDrafts } from "./axisDraftsCommit";
import { axisDraft } from "./axisDialogModel";
import { hiddenFrameSides } from "./axisFrameSides";
import type { AxisFormat } from "./axisFormat";
import { createFigureDocument } from "./figureDocument";
import { buildFigureSpecFromDocument } from "./figureSpec";
import type { OriginFigureEntry } from "./originFigures";
import { resolveSpatialPanels } from "./originSpatialPanels";
import { defaultPageSetup } from "./pageGeometry";
import { defaultPlotView, snapshotView } from "./plotview";
import { buildSpatialPageRequest } from "./spatialPageExport";
import type { Dataset, OriginFigure } from "./types";

const FIXTURE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "origin_open_sides.json");
type Sides = OriginFigure["axis_sides"];

/** [name, the lower layer's sides, the upper layer's, the sides Origin's picture of the graph has] */
const CASES: [string, Sides, Sides, string[]][] = [
  ["Absorption-D3 PBE0", ["bottom", "left"], ["right"], ["bottom", "left", "right"]],
  ["PNR Graph24", ["bottom", "left"], ["top", "right"], ["bottom", "left", "right", "top"]],
  ["no right line", ["bottom", "left"], [], ["bottom", "left"]],
  ["no line at all", [], [], []],
  ["sides not known", undefined, undefined, ["bottom", "left", "right", "top"]],
];

const ds: Dataset = {
  id: "d", name: "P:Book2",
  data: {
    time: [0, 1, 2, 3], values: [[20, 900], [30, 700], [25, 800], [40, 600]], labels: ["b", "c"], units: ["", ""],
    metadata: { origin_book: "Book2", x_column_name: "A", origin_column_names: ["B", "C"] },
  },
};
const PAGE = { width: 100, height: 100 };
const LOW = { left: 10, top: 55, right: 90, bottom: 95 };
const layer = (n: number, column: string, y: [number, number], axis_sides: Sides, frame = LOW): OriginFigureEntry =>
  ({
    id: `f${n}`, stem: "P", datasetId: "d", siblingIds: ["d"],
    figure: {
      name: "Graph1", layer: n, x_from: 0, x_to: 3, x_log: false, y_from: y[0], y_to: y[1], y_log: false, n_curves: 1, annotations: [],
      frame, page: PAGE, curves: [{ book: "Book2", x: "A", y: column }], ...(axis_sides ? { axis_sides } : {}),
    } as OriginFigure,
  });
const pair = (main: Sides, upper: Sides) => [layer(1, "B", [0, 50], main), layer(2, "C", [500, 1000], upper)];

/** The box's sides for these formats, as the canvas draws them (`limitFrame`). */
const drawn = (x: AxisFormat, y: AxisFormat, y2: AxisFormat | null): string[] => {
  const off = hiddenFrameSides(x, y, y2);
  return ["bottom", "left", "right", "top"].filter((s) => !off.has(s as never));
};

/** Import the pair, edit the title of X and the tick length of Y in the Axis popup, export. */
function alone(main: Sides, upper: Sides) {
  useApp.setState({ ...defaultPlotView(), datasets: [ds], activeId: null, originFigures: pair(main, upper) as never, history: [], future: [] });
  useApp.getState().applyOriginFigure("f1");
  const view = useApp.getState();
  expect(commitAxisDrafts({ x: { ...axisDraft(view, "x"), title: "Energy" }, y: { ...axisDraft(view, "y"), majorLen: "6" } })).toBe(true);
  const s = useApp.getState();
  const { x_fmt, y_fmt, y2_fmt } = buildFigureSpecFromDocument(createFigureDocument({ id: "w1", name: "A", datasetId: "d", view: snapshotView(s) }), ds, "sides", { fmt: "png" }) as unknown as Record<string, AxisFormat | undefined>;
  return { screen: drawn(s.xFmt, s.yFmt, s.y2Fmt), figure: { x_fmt: x_fmt ?? null, y_fmt: y_fmt ?? null, y2_fmt: y2_fmt ?? null } };
}

/** The same pair as one panel of a page (a third layer has a frame of its own). */
function asPanel(main: Sides, upper: Sides) {
  const other = layer(3, "B", [0, 60], ["bottom", "left"], { left: 10, top: 5, right: 90, bottom: 45 });
  const { panels } = resolveSpatialPanels([...pair(main, upper), other], [ds])!;
  const at = panels.findIndex((p) => p.y2Keys?.length);
  const spec = buildSpatialPageRequest(panels, new Map([["d", ds.data]]), defaultPageSetup())!.panels[at].figure;
  const f = panels[at].fmt;
  const full = (p?: Partial<AxisFormat>): AxisFormat => ({ mode: "auto", digits: 2, ...p });
  return { screen: drawn(full(f?.x), full(f?.y), f?.y2 ? full(f.y2) : null), panel: { x_fmt: spec.x_fmt ?? null, y_fmt: spec.y_fmt ?? null, y2_fmt: spec.y2_fmt ?? null } };
}

beforeAll(async () => {
  await loadOriginApplyLibs();
});
beforeEach(() => void useApp.setState({ ...defaultPlotView(), history: [], future: [] }));

describe("the open sides of an imported double-Y graph", () => {
  it.each(CASES)("%s: the screen has Origin's sides after an edit, alone and as a panel", (_name, main, upper, want) => {
    expect(alone(main, upper).screen).toEqual(want);
    expect(asPanel(main, upper).screen).toEqual(want);
  });

  it("matches the committed wire fixture, which the export draws", () => {
    const now = JSON.parse(JSON.stringify(CASES.map(([name, main, upper, sides]) => ({ name, sides, figure: alone(main, upper).figure, panel: asPanel(main, upper).panel }))));
    if (process.env.OPEN_SIDES_FIXTURE_WRITE === "1") writeFileSync(FIXTURE, JSON.stringify(now, null, 2) + "\n", "utf8");
    expect(now).toEqual(JSON.parse(readFileSync(FIXTURE, "utf8")));
  });
});
