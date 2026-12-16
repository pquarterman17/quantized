// A right-click on a BACKGROUND Statistics window raises it, which swaps its plot for the focused stage: the window leaves a request on the
// pointer-down (capture phase, before the swap) so that stage opens Copy figure / Export figure… on the window that was clicked.
// A left click leaves none.

import { fireEvent, render, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { statsBox } from "../../lib/api";
import { defaultPlotView } from "../../lib/plotview";
import type { Dataset } from "../../lib/types";
import { requestStatFigureMenu } from "../Stage/useStatFigureMenu";
import { BackgroundStatWindow } from "./BackgroundAltModes";

vi.mock("../../lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../lib/api")>()), statsBox: vi.fn() }));
vi.mock("../Stage/statRender", () => ({ draw: () => {} }));
vi.mock("uplot", () => ({ default: class {} }));
vi.mock("../Stage/useStatFigureMenu", () => ({ requestStatFigureMenu: vi.fn() }));

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

const DS: Dataset = {
  id: "bg", name: "bg.csv",
  data: { time: [1, 2, 3], values: [[1, 4], [2, 5], [3, 6]], labels: ["a", "b"], units: ["", ""], metadata: {} },
};

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.mocked(statsBox).mockRejectedValue(new Error("offline"));
  vi.mocked(requestStatFigureMenu).mockClear();
});

describe("BackgroundStatWindow right-click", () => {
  it("asks the stage that takes its place for the figure menu, on a right-button pointer-down only", async () => {
    const { container } = render(<BackgroundStatWindow dataset={DS} view={{ ...defaultPlotView(), statMode: true }} />);
    await waitFor(() => expect(container.querySelector("canvas")).not.toBeNull());
    const canvas = container.querySelector("canvas") as Element;
    fireEvent.pointerDown(canvas, { button: 0 });
    expect(vi.mocked(requestStatFigureMenu)).not.toHaveBeenCalled();
    fireEvent.pointerDown(canvas, { button: 2 });
    expect(vi.mocked(requestStatFigureMenu)).toHaveBeenCalledTimes(1);
  });
});
