// The Statistics stage's tool tray in a short window: it starts with its first row, and "More" opens the rest, so no control is cut
// mid-row behind a scrollbar nobody sees; a tall window starts open, as before.
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import StatStage from "./StatStage";

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

const DS: Dataset = {
  id: "t", name: "t.csv",
  data: { time: [1, 2, 3], values: [[1, 2], [2, 3], [3, 4]], labels: ["a", "b"], units: ["", ""], metadata: {} },
};
const height = window.innerHeight;

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  useApp.setState({ statMode: true, datasets: [DS], activeId: "t", selection: null, yKeys: [0, 1], xKey: null, seriesOrder: null, statStageSeed: null, statMarks: {}, statPicks: {}, history: [], future: [] });
});
afterEach(() => {
  Object.defineProperty(window, "innerHeight", { value: height, configurable: true });
  vi.unstubAllGlobals();
});

describe("the statistics tool tray", () => {
  it("starts with the mode row in a short window and opens the options with the button", async () => {
    Object.defineProperty(window, "innerHeight", { value: 600, configurable: true });
    render(<StatStage />);
    expect(screen.queryByRole("combobox", { name: "group by" })).toBeNull();
    expect(screen.getByRole("radio", { name: "Box" })).toBeInTheDocument();
    const more = screen.getByRole("button", { name: /statistics plot options/i });
    expect(more).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(more);
    expect(more).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("combobox", { name: "group by" })).toBeInTheDocument();
  });

  it("folds when the stage it sits in is short (1360 x 768: ~640 px), and caps the open tray under half the stage", async () => {
    Object.defineProperty(window, "innerHeight", { value: 768, configurable: true });
    const stageHeight = vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("qzk-stage") ? 640 : 0;
    });
    const { container } = render(<StatStage />);
    expect(screen.queryByRole("combobox", { name: "group by" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /statistics plot options/i }));
    const tray = container.querySelector<HTMLElement>(".qzk-float-tools")!;
    expect(parseFloat(tray.style.maxHeight)).toBeLessThanOrEqual(45);
    stageHeight.mockRestore();
  });

  it("stays open in a tall stage", () => {
    Object.defineProperty(window, "innerHeight", { value: 900, configurable: true });
    const stageHeight = vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockImplementation(function (this: HTMLElement) {
      return this.classList.contains("qzk-stage") ? 780 : 0;
    });
    render(<StatStage />);
    expect(screen.getByRole("combobox", { name: "group by" })).toBeInTheDocument();
    stageHeight.mockRestore();
  });

  it("starts open in a tall window", () => {
    Object.defineProperty(window, "innerHeight", { value: 900, configurable: true });
    render(<StatStage />);
    expect(screen.getByRole("combobox", { name: "group by" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /statistics plot options/i })).toHaveAttribute("aria-expanded", "true");
  });
});
