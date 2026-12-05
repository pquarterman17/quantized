// Brackets placed by hand (plan item 53, S25) through the real pieces a user touches: Insert > Significance bracket and two clicks on the
// real Statistics stage and store, the export request the stage builds, and on the real canvas component: drag a bracket, double-click, the
// right-click menu (edit, reset, delete, detach). Waits are on stored or rendered STATE.

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { insertSigBracket, sigBracketBlock } from "../../lib/sigBracketCommand";
import { cleanSigHand } from "../../lib/sigHand";
import { buildComparisons } from "../../lib/statComparisons";
import { resolveStatMarks } from "../../lib/statMarks";
import { boxStatsClient } from "../../lib/statstage";
import { activeStatExporter, type StatStageRequest } from "../../lib/statStageBridge";
import { statsBox } from "../../lib/api";
import { addHandBracket } from "../../store/sigHandActions";
import { disarmSigBracket, useSigBracketTool } from "../../store/sigBracketTool";
import { useFigureDialog } from "../../store/figureDialogs";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import { layoutComparisons } from "./statCompareLayout";
import { applyHand } from "./statHandLayout";
import { plotRect, type StatDrawData } from "./statRender";
import { sigFrame } from "./statSigHit";
import StatStage from "./StatStage";
import StatStageCanvas from "./StatStageCanvas";

vi.mock("../../lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../lib/api")>()), statsBox: vi.fn() }));

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}
const DS: Dataset = {
  id: "ds", name: "ds",
  data: {
    time: [0, 1, 2, 3, 4, 5, 6, 7, 8],
    values: [[0, 1], [0, 2], [0, 3], [1, 4], [1, 5], [1, 6], [2, 9], [2, 10], [2, 11]],
    labels: ["grp", "y"], units: ["", ""], metadata: {}, cat_levels: { 0: ["A", "B", "C"] },
  },
};
const hand = () => cleanSigHand(useApp.getState().statMarks.box?.sigHand);

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.mocked(statsBox).mockRejectedValue(new Error("offline"));
  disarmSigBracket();
  useFigureDialog.setState({ open: null });
  useApp.setState({
    theme: "dark", accent: "violet", datasets: [DS], activeId: "ds", selection: null, yKeys: [1], xKey: null, seriesOrder: null,
    statStageSeed: null, statMarks: {}, statMode: true, statPicks: {}, history: [], future: [], annotations: [], shapes: [], plotTool: "pointer", analysisResults: [],
  });
});

const BOXES = ["A", "B", "C"].map((label, i) => ({ ...boxStatsClient([1 + 4 * i, 2 + 4 * i, 3 + 4 * i]), label }));
const base = (): Extract<StatDrawData, { mode: "box" }> => ({ mode: "box", boxes: BOXES, valueLabel: "y", groupLabel: "grp", marks: resolveStatMarks("box", {}) });

describe("the tool, on the real stage", () => {
  it("Insert arms it; two clicks on two groups add one bracket, one undo step takes it back", async () => {
    render(<StatStage />);
    const host = await screen.findByTestId("stat-canvas-host");
    act(() => insertSigBracket());
    expect(useSigBracketTool.getState().armed).toBe(true);
    const rect = plotRect(600, 400, base());
    const at = (i: number) => ({ clientX: rect.x + ((i + 0.5) / 3) * rect.w, clientY: rect.y + rect.h / 2 });
    fireEvent.click(host, at(0));
    expect(useSigBracketTool.getState().first).toBe("A");
    expect(hand()).toHaveLength(0);
    fireEvent.click(host, at(2));
    await waitFor(() => expect(hand()).toHaveLength(1));
    expect(hand()[0]).toMatchObject({ a: "A", b: "C", text: "*" });
    expect(useSigBracketTool.getState().armed).toBe(false);
    act(() => useApp.getState().undo());
    expect(hand()).toHaveLength(0);
  });

  it("refuses with the reason where the plot has no groups", () => {
    expect(sigBracketBlock({ statMode: false, statPicks: {}, polarMode: false })).toMatch(/box, violin, strip or bar/);
    expect(sigBracketBlock({ statMode: true, statPicks: { mode: "qq" }, polarMode: false })).toMatch(/qq plot has no groups/);
    expect(sigBracketBlock({ statMode: true, statPicks: { mode: "box", cols: { facet: 2 } }, polarMode: false })).toMatch(/faceted/);
    expect(sigBracketBlock({ statMode: true, statPicks: { mode: "bar" }, polarMode: false })).toBeNull();
  });

  it("the figure's request carries the bracket, laid out clear of the data, and a plot without one is unchanged", async () => {
    render(<StatStage />);
    const exporter = activeStatExporter({ polarMode: false, statMode: true });
    expect(exporter).not.toBeNull();
    const grab = async (): Promise<StatStageRequest> => {
      let got: StatStageRequest | null = null;
      await exporter?.("svg", { deliver: async (req) => { got = req; } });
      return got as unknown as StatStageRequest;
    };
    const plain = await grab();
    expect((plain.spec as { comparisons?: unknown }).comparisons).toBeUndefined();
    act(() => void addHandBracket("box", "A", "C", "**"));
    await waitFor(async () => expect(((await grab()).spec as { comparisons?: unknown }).comparisons).toBeDefined());
    const spec = (await grab()).spec as { comparisons: { brackets: { a: number; b: number; y: number; label: string; hand?: string }[]; top: number } };
    expect(spec.comparisons.brackets).toHaveLength(1);
    expect(spec.comparisons.brackets[0]).toMatchObject({ a: 0, b: 2, label: "**", hand: "h1" });
    expect(spec.comparisons.brackets[0].y).toBeGreaterThan(11); // above the tallest group it spans
    expect(spec.comparisons.top).toBeGreaterThan(spec.comparisons.brackets[0].y);
  });
});

describe("the gestures, on the real canvas", () => {
  const auto = () => {
    const d = base();
    const r = buildComparisons("tukey", "brackets", false, [2, 6, 10], [{ a: 0, b: 1, p: 0.001 }], null);
    if ("error" in r) throw new Error(r.error);
    return layoutComparisons(d, r, [0, 1, 2]);
  };
  const stage = (_id?: string, withAuto = false) => {
    const d = base();
    useApp.setState({ statMarks: { box: { sigHand: [{ id: "h1", a: "A", b: "C", text: "ns" }] } } });
    const { marks } = applyHand(d, withAuto ? auto() : null, cleanSigHand(useApp.getState().statMarks.box?.sigHand));
    const data: StatDrawData = { ...d, comparisons: marks };
    const onSig = vi.fn();
    const r = render(<StatStageCanvas data={data} theme="dark" accent="violet" notes onSigDoubleClick={onSig} onAxis={() => undefined} />);
    return { data, onSig, host: r.container.firstElementChild as HTMLElement, f: sigFrame(data, 600, 400)! };
  };

  it("drags a bracket up: it keeps the height it was dropped at, one undo step", async () => {
    const { host, f, data } = stage();
    const b = (data as { comparisons: { brackets: { a: number; b: number; y: number }[] } }).comparisons.brackets[0];
    const x = f.cx(b.a) + 3;
    const y0 = f.vy(b.y);
    fireEvent.mouseDown(host, { clientX: x, clientY: y0, button: 0 });
    fireEvent.mouseMove(window, { clientX: x, clientY: y0 - 40 });
    expect(await screen.findByTestId("hand-bracket-ghost")).toBeTruthy();
    fireEvent.mouseUp(window, { clientX: x, clientY: y0 - 40 });
    await waitFor(() => expect(hand()[0].y).toBeGreaterThan(b.y));
    expect(screen.queryByTestId("hand-bracket-ghost")).toBeNull();
    act(() => useApp.getState().undo());
    expect(hand()[0].y).toBeUndefined();
  });

  it("a press without a move changes nothing", () => {
    const { host, f, data } = stage();
    const b = (data as { comparisons: { brackets: { a: number; y: number }[] } }).comparisons.brackets[0];
    fireEvent.mouseDown(host, { clientX: f.cx(b.a) + 3, clientY: f.vy(b.y), button: 0 });
    fireEvent.mouseUp(window, { clientX: f.cx(b.a) + 3, clientY: f.vy(b.y) });
    expect(hand()[0].y).toBeUndefined();
    expect(useApp.getState().history).toHaveLength(0);
  });

  it("a double-click on a hand bracket names it; on an automatic one it does not", () => {
    const { host, f, data, onSig } = stage(undefined, true);
    const brackets = (data as { comparisons: { brackets: { a: number; b: number; y: number; hand?: string }[] } }).comparisons.brackets;
    const mine = brackets.find((b) => b.hand)!;
    const theirs = brackets.find((b) => !b.hand)!;
    fireEvent.doubleClick(host, { clientX: f.cx(mine.a) + 3, clientY: f.vy(mine.y) });
    expect(onSig).toHaveBeenLastCalledWith("h1");
    fireEvent.doubleClick(host, { clientX: f.cx(theirs.a) + 3, clientY: f.vy(theirs.y) });
    expect(onSig).toHaveBeenLastCalledWith(undefined);
  });

  it("the right-click menu deletes a hand bracket in one undo step, and detaches an automatic one", async () => {
    const { host, f, data } = stage(undefined, true);
    const brackets = (data as { comparisons: { brackets: { a: number; b: number; y: number; hand?: string; label: string }[] } }).comparisons.brackets;
    const theirs = brackets.find((b) => !b.hand)!;
    fireEvent.contextMenu(host, { clientX: f.cx(theirs.a) + 3, clientY: f.vy(theirs.y) });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Detach to a hand bracket" }));
    await waitFor(() => expect(hand()).toHaveLength(2));
    expect(hand()[1]).toMatchObject({ a: "A", b: "B", text: theirs.label, y: theirs.y });
    const mine = brackets.find((b) => b.hand)!;
    fireEvent.contextMenu(host, { clientX: f.cx(mine.a) + 3, clientY: f.vy(mine.y) });
    fireEvent.click(await screen.findByRole("menuitem", { name: "Delete bracket" }));
    await waitFor(() => expect(hand()).toHaveLength(1));
    act(() => useApp.getState().undo());
    expect(hand()).toHaveLength(2);
  });
});
