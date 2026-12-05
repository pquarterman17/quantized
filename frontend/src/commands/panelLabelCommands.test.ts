// "Label all panels…" through its real entry point: the dialog's answers, the real store and the page's real labels (one undo step,
// nothing doubled, notes that are words kept, labels that follow a panel because they are pinned to its frame).
import { beforeEach, describe, expect, it, vi } from "vitest";

import { askParams } from "../components/overlays/ParamDialog";
import { spatialComposition, spatialPanelsOf } from "../lib/composition";
import type { SpatialPanel } from "../lib/multipanel";
import { pageLabelsFor } from "../lib/panelLayout";
import { useApp } from "../store/useApp";
import { runLabelAllPanels } from "./panelLabelCommands";

vi.mock("../components/overlays/ParamDialog", () => ({ askParams: vi.fn() }));
vi.mock("../store/toasts", () => ({ toast: vi.fn() }));

const entry = (id: string, notes?: { text: string; u: number; v: number }[], marks?: string[]) =>
  ({ id, figure: { name: id, page_notes: notes, annotations: marks ?? [], annotation_marks: marks?.map((text) => ({ text, x: 0.1, y: 0.9 })) } }) as never;
const panel = (fig: string, r: [number, number, number, number]): SpatialPanel => ({
  datasetId: "d", xKey: null, yKeys: [0], xLim: [0, 1], yLim: [0, 1], xLog: false, yLog: false, row: 0, col: 0, sourceFigureIds: [fig],
  pageRect: { left: r[0], top: r[1], width: r[2], height: r[3] }, pageAspect: 1.5,
});
const figs = () => useApp.getState().originFigures;
const texts = (id: string) => (figs().find((e) => e.id === id)?.figure.page_notes ?? []).map((n) => n.text);

function setup(): void {
  // panel d already has Origin's own "(d)" text box in its layer, next to a word note that is not a label
  const d = { ...panel("d", [0.55, 0.52, 0.4, 0.4]), annotations: [{ id: "figann-d-0-0", x: 0, y: 0, text: "(d)" }, { id: "figann-d-0-1", x: 0, y: 0, text: "TaN" }] };
  const panels = [d, panel("b", [0.55, 0.1, 0.4, 0.4]), panel("c", [0.1, 0.5, 0.4, 0.4]), panel("a", [0.1, 0.1, 0.4, 0.4])];
  const originFigures = [entry("a"), entry("b", [{ text: "(x)", u: 0.02, v: 0.02 }, { text: "TaN", u: 0.5, v: 0.5 }]), entry("c"), entry("d", undefined, ["(d)", "TaN"])];
  const withLabels = panels.map((p) => ({ ...p, pageLabels: pageLabelsFor(p.sourceFigureIds, originFigures) }));
  useApp.setState(useApp.getInitialState(), true);
  useApp.setState({ composition: spatialComposition(withLabels), originFigures, history: [], future: [], status: "" });
}
const answer = (v: Record<string, unknown>) => vi.mocked(askParams).mockResolvedValue(v as never);

beforeEach(() => { vi.clearAllMocks(); setup(); });

describe("Label all panels", () => {
  it("keep: labels every panel in reading order, never a second one on a panel that has one, in one undo step", async () => {
    answer({ style: "(a)", place: "inside top left", existing: "keep" });
    await runLabelAllPanels(useApp.getState);
    expect(texts("a")).toEqual(["(a)"]);
    expect(texts("b")).toEqual(["(x)", "TaN"]); // kept as it was
    expect(texts("c")).toEqual(["(c)"]); // numbered in reading order: a, b, c, d
    expect(texts("d")).toEqual([]); // d has its layer's own "(d)" text box: no second label on top of it
    expect(useApp.getState().history.length).toBe(1);
    const labels = spatialPanelsOf(useApp.getState().composition)!.map((p) => (p.pageLabels ?? []).map((l) => l.text));
    expect(labels).toEqual([[], ["(x)", "TaN"], ["(c)"], ["(a)"]]); // the stage's panels carry them
    useApp.getState().undo();
    expect(texts("a")).toEqual([]);
    expect(texts("d")).toEqual([]);
  });

  it("replace: the old label goes, a note that is a word stays, and the new one takes the panel's number", async () => {
    answer({ style: "A)", place: "outside top left", existing: "replace" });
    await runLabelAllPanels(useApp.getState);
    expect(texts("b")).toEqual(["TaN", "B)"]);
    expect(texts("a")).toEqual(["A)"]);
    const a = figs().find((e) => e.id === "a")!.figure.page_notes![0];
    expect(a.u).toBe(0);
    expect(a.v).toBeLessThan(0); // outside: above the frame
    // Origin's own "(d)" text box of panel d is replaced (gone from the entry and the panel), its word note "TaN" stays
    expect(texts("d")).toEqual(["D)"]);
    const d = figs().find((e) => e.id === "d")!.figure;
    expect(d.annotations).toEqual(["TaN"]);
    expect(d.annotation_marks!.map((m) => m.text)).toEqual(["TaN"]);
    expect(spatialPanelsOf(useApp.getState().composition)![0].annotations!.map((x) => x.text)).toEqual(["TaN"]);
    useApp.getState().undo();
    expect(figs().find((e) => e.id === "d")!.figure.annotations).toEqual(["(d)", "TaN"]); // one undo step takes it all back
  });

  it("running it twice with keep adds nothing the second time", async () => {
    answer({ style: "(a)", place: "inside top left", existing: "keep" });
    await runLabelAllPanels(useApp.getState);
    // the panels now carry their labels, as the stage re-derives them
    const n = useApp.getState().history.length;
    await runLabelAllPanels(useApp.getState);
    expect(texts("a")).toEqual(["(a)"]);
    expect(useApp.getState().history.length).toBe(n);
  });

  it("a cancelled dialog changes nothing; a page with no panels says so", async () => {
    vi.mocked(askParams).mockResolvedValue(null);
    await runLabelAllPanels(useApp.getState);
    expect(texts("a")).toEqual([]);
    expect(useApp.getState().history.length).toBe(0);
    useApp.setState({ composition: null });
    await runLabelAllPanels(useApp.getState);
    expect(useApp.getState().status).toMatch(/imported multi-panel page/);
  });
});
