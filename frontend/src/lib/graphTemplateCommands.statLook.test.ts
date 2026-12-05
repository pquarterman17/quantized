// Copy Format then Paste Format between two graphs through the real store commands (plan item 53, P96): the statistics look moves, one undo
// step restores it, the target's own test and picks stay.

import { beforeEach, expect, it, vi } from "vitest";

import { copyStageFormat, pasteStageFormat, resetCopiedFormatForTests } from "./graphTemplateCommands";
import { defaultPlotView } from "./plotview";
import type { Dataset } from "./types";
import { useApp } from "../store/useApp";

vi.mock("../store/paramDialog", () => ({ askParams: vi.fn() }));
vi.mock("../store/confirmDialog", () => ({ askConfirm: vi.fn() }));

const csv = (id: string): Dataset => ({ id, name: `${id}.csv`, data: { time: [0, 1, 2], values: [[1, 2], [2, 3], [3, 4]], labels: ["A", "B"], units: ["", ""], metadata: {} } });

beforeEach(() => {
  localStorage.clear();
  resetCopiedFormatForTests();
  useApp.setState({ ...defaultPlotView(), datasets: [csv("a"), csv("b")], activeId: "a", history: [], future: [], status: "" });
});

it("moves the look of a statistics plot to another graph, keeps its own picks, and undoes in one step", () => {
  useApp.setState({
    statMarks: { box: { points: "all", sigLook: { size: 9 }, seriesLooks: { "*": { fillColor: "#112233" } }, comparisons: "brackets" } },
    statPicks: { mode: "box" },
  });
  copyStageFormat(useApp.getState);
  useApp.setState({ ...defaultPlotView(), activeId: "b", statMarks: { box: { comparisons: "letters", compareMethod: "tukey" } }, statPicks: { mode: "violin" }, history: [] });
  pasteStageFormat(useApp.getState);
  const s = useApp.getState();
  expect(s.statMarks.box).toEqual({ comparisons: "letters", compareMethod: "tukey", points: "all", sigLook: { size: 9 }, seriesLooks: { "*": { fillColor: "#112233" } } });
  expect(s.statPicks).toEqual({ mode: "violin" });
  expect(s.history).toHaveLength(1);
  s.undo();
  expect(useApp.getState().statMarks.box).toEqual({ comparisons: "letters", compareMethod: "tukey" });
});

it("a graph without a statistics look pastes exactly as before", () => {
  copyStageFormat(useApp.getState);
  useApp.setState({ ...defaultPlotView(), activeId: "b", statMarks: { box: { points: "none" } } });
  pasteStageFormat(useApp.getState);
  expect(useApp.getState().statMarks).toEqual({ box: { points: "none" } });
});
