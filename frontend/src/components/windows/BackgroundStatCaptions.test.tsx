// A bar chart in an unfocused window names its series by the window's own captions (an Origin legend's "C", "M", "L"), as the
// focused stage does: the same chart must not read "B", "D", "F" once another window has the focus.

import { render } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { defaultPlotView } from "../../lib/plotview";
import type { Dataset } from "../../lib/types";
import { useStatStage } from "../Stage/useStatStage";
import { BackgroundStatWindow } from "./BackgroundAltModes";

vi.mock("../Stage/useStatStage", () => ({ useStatStage: vi.fn(() => ({ draw: null })) }));
vi.mock("../Stage/StatStagePlot", () => ({ default: () => null }));
vi.mock("uplot", () => ({ default: class {} }));

it("passes the view's series captions and error columns to the stage", () => {
  const ds: Dataset = { id: "d", name: "d", data: { time: [0, 1], values: [[1], [2]], labels: ["B"], units: [""], metadata: {} } };
  const view = { ...defaultPlotView(), statMode: true, seriesLabels: { 0: "C" }, errKeys: { 0: 1 } };
  render(<BackgroundStatWindow dataset={ds} view={view} />);
  expect(vi.mocked(useStatStage).mock.calls[0][0]).toMatchObject({ seriesLabels: { 0: "C" }, errKeys: { 0: 1 } });
});
