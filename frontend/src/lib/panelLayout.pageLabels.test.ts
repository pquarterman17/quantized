// Origin page labels (F-368): the position function against the wire case the export asserts too
// (tests/fixtures/wire/page_labels.json, tests/test_figure_page_labels.py), what a panel collects from its figure
// entries, and an edit or delete through the store, one undo step.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";

import { spatialPanelsOf } from "./composition";
import { editPageLabel } from "./pageLabelEdit";
import { clearPageLabel, pageLabelsFor, pageLabelXY } from "./panelLayout";
import type { SpatialPanel } from "./multipanel";
import type { OriginFigureEntry } from "./originFigures";
import { useApp } from "../store/useApp";

const F = JSON.parse(
  readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "tests", "fixtures", "wire", "page_labels.json"), "utf8"),
) as {
  cases: { name: string; rect: [number, number, number, number]; u: number; v: number; x: number; y: number }[];
  clear: { rect: [number, number, number, number]; w: number; h: number; band: number; gap: number; cases: { name: string; x: number; y: number; avoid?: [number, number, number, number][]; to_x: number; to_y: number }[] };
  agree: { screen_px: [number, number, number, number]; export_rect: [number, number, number, number] };
};
const rect = ([left, top, width, height]: number[]) => ({ left, top, width, height });

describe("the one position function, against the export's wire case", () => {
  it.each(F.cases)("$name", (c) => {
    const { x, y } = pageLabelXY(rect(c.rect), c);
    expect(x).toBeCloseTo(c.x, 12);
    expect(y).toBeCloseTo(c.y, 12);
  });

  it.each(F.cases)("$name: the screen and the export frame put it at the same offset in frame fractions", (c) => {
    for (const r of [F.agree.screen_px, F.agree.export_rect]) {
      const f = rect(r);
      const { x, y } = pageLabelXY(f, c);
      expect((x - f.left) / f.width).toBeCloseTo(c.u, 12);
      expect((y - f.top) / f.height).toBeCloseTo(c.v, 12);
    }
  });
});

describe("a label stays off the frame's edge and its tick numbers, as in the export", () => {
  it.each(F.clear.cases)("$name", (c) => {
    const k = F.clear;
    expect(clearPageLabel(rect(k.rect), { x: c.x, y: c.y }, { w: k.w, h: k.h }, k.band, k.gap, (c.avoid ?? []).map(rect))).toEqual({ x: c.to_x, y: c.to_y });
  });
});

const entry = (id: string, notes: { text: string; u: number; v: number }[]): OriginFigureEntry =>
  ({ id, stem: "s", figure: { page_notes: notes }, datasetId: null, siblingIds: [] }) as unknown as OriginFigureEntry;

describe("what a panel collects", () => {
  it("takes the notes of every entry it stands for, with their place in the entry", () => {
    const entries = [entry("a", [{ text: "(a)", u: -0.1, v: -0.1 }]), entry("b", [{ text: "x", u: 0, v: 0 }, { text: "(b)", u: 1, v: 1 }])];
    expect(pageLabelsFor(["a", "b"], entries).map((l) => [l.figureId, l.index, l.text])).toEqual([["a", 0, "(a)"], ["b", 0, "x"], ["b", 1, "(b)"]]);
  });
  it("leaves out a label with markup, a blank one and a non-finite position", () => {
    const entries = [entry("a", [{ text: "$x$", u: 0, v: 0 }, { text: " ", u: 0, v: 0 }, { text: "ok", u: NaN, v: 0 }, { text: "(c)", u: 0, v: 0 }])];
    expect(pageLabelsFor(["a"], entries).map((l) => l.text)).toEqual(["(c)"]);
  });
  it("an entry without notes gives none", () => {
    expect(pageLabelsFor(["a", "gone"], [{ id: "a", figure: {} }])).toEqual([]);
  });
});

describe("editing a label through the store", () => {
  const panel = (labels: ReturnType<typeof pageLabelsFor>): SpatialPanel => ({ datasetId: "d", sourceFigureIds: ["a"], pageLabels: labels }) as unknown as SpatialPanel;
  beforeEach(() => {
    const entries = [entry("a", [{ text: "(a)", u: -0.1, v: -0.1 }, { text: "(b)", u: 0.5, v: -0.2 }])];
    useApp.setState({
      originFigures: entries,
      composition: { kind: "spatial", panels: [panel(pageLabelsFor(["a"], entries))] },
    });
  });
  const labels = () => spatialPanelsOf(useApp.getState().composition)![0].pageLabels ?? [];
  const notes = () => useApp.getState().originFigures[0].figure.page_notes;

  it("a text edit changes the saved note and the panel's label, and one undo restores both", () => {
    expect(editPageLabel("a", 1, { text: "(z)" })).toBe(true);
    expect(notes()![1].text).toBe("(z)");
    expect(labels().map((l) => l.text)).toEqual(["(a)", "(z)"]);
    useApp.getState().undo();
    expect(notes()![1].text).toBe("(b)");
    expect(labels().map((l) => l.text)).toEqual(["(a)", "(b)"]);
  });

  it("a move changes u and v only", () => {
    editPageLabel("a", 0, { u: 0.25, v: 0.5 });
    expect(notes()![0]).toEqual({ text: "(a)", u: 0.25, v: 0.5 });
  });

  it("a delete removes it, the next label keeps its text and takes the next index, and undo brings it back", () => {
    expect(editPageLabel("a", 0, null)).toBe(true);
    expect(labels().map((l) => [l.text, l.index])).toEqual([["(b)", 0]]);
    useApp.getState().undo();
    expect(labels().map((l) => l.text)).toEqual(["(a)", "(b)"]);
  });

  it("deleting the last label leaves the panel without the key, and a no-change edit is no history step", () => {
    editPageLabel("a", 0, null);
    editPageLabel("a", 0, null);
    expect(spatialPanelsOf(useApp.getState().composition)![0]).not.toHaveProperty("pageLabels");
    expect(editPageLabel("a", 0, { text: "(b)" })).toBe(false);
    expect(editPageLabel("nope", 0, null)).toBe(false);
  });
});
