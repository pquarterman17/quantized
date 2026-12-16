// Right-click on a Statistics plot: Copy figure and Export figure…, the commands the X-Y plot's menu runs. Through the real stage;
// the two commands themselves are mocked at their lazy modules (they render on the server).

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { figureViewSettled } from "../../commands/fileCommands";
import { statsBox } from "../../lib/api";
import { runCopyFigureCommand } from "../../lib/copyFigureCommand";
import { runExportFigureView } from "../../lib/exportFigureView";
import type { Dataset } from "../../lib/types";
import { useApp } from "../../store/useApp";
import StatStage from "./StatStage";
import { requestStatFigureMenu } from "./useStatFigureMenu";

vi.mock("../../lib/api", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../lib/api")>()), statsBox: vi.fn() }));
vi.mock("../../lib/copyFigureCommand", () => ({ runCopyFigureCommand: vi.fn(async () => {}), runCopyFigureSvgCommand: vi.fn(async () => {}) }));
vi.mock("../../lib/exportFigureView", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../lib/exportFigureView")>()), runExportFigureView: vi.fn(async () => {}) }));

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}

const DS: Dataset = {
  id: "m1", name: "m1.csv",
  data: { time: [1, 2, 3, 4], values: [[1, 5], [2, 6], [3, 7], [4, 9]], labels: ["a", "b"], units: ["", ""], metadata: {} },
};

const items = () => screen.queryAllByRole("menuitem").map((e) => e.textContent);

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  vi.mocked(statsBox).mockRejectedValue(new Error("offline"));
  vi.mocked(runCopyFigureCommand).mockClear();
  vi.mocked(runExportFigureView).mockClear();
  useApp.setState({
    statMode: true, theme: "dark", accent: "violet", datasets: [DS], activeId: "m1", selection: null, yKeys: null, xKey: null,
    seriesOrder: null, statStageSeed: null, statMarks: {}, statPicks: {}, history: [], future: [],
  });
});

describe("the Statistics plot's right-click menu", () => {
  it("offers Copy figure and Export figure… on the plot, and runs the X-Y plot's commands", async () => {
    const { container } = render(<StatStage />);
    await waitFor(() => expect(container.querySelector("canvas")).not.toBeNull());
    await waitFor(() => expect(screen.getByRole("button", { name: /Export/ })).toBeEnabled());
    fireEvent.contextMenu(container.querySelector("canvas") as Element);
    await screen.findByRole("menuitem", { name: "Copy figure" });
    expect(items()).toContain("Export figure…");

    await userEvent.click(screen.getByRole("menuitem", { name: "Copy figure" }));
    await vi.dynamicImportSettled();
    expect(vi.mocked(runCopyFigureCommand)).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("menuitem", { name: "Copy figure" })).toBeNull(); // a pick closes the menu

    fireEvent.contextMenu(container.querySelector("canvas") as Element);
    await userEvent.click(await screen.findByRole("menuitem", { name: "Export figure…" }));
    await figureViewSettled(); // the command loads its module lazily
    expect(vi.mocked(runExportFigureView)).toHaveBeenCalledTimes(1);
  });

  it("leaves the tool bar's own right-click alone, unless a background window's right-click raised this stage", async () => {
    const { container } = render(<StatStage />);
    await waitFor(() => expect(container.querySelector("canvas")).not.toBeNull());
    const stage = container.querySelector(".qzk-stage") as Element;
    fireEvent.contextMenu(screen.getByRole("radio", { name: "Violin" }));
    expect(items()).toEqual([]);
    requestStatFigureMenu(); // the background window's pointer-down, before the swap
    fireEvent.contextMenu(stage);
    expect(await screen.findByRole("menuitem", { name: "Copy figure" })).toBeInTheDocument();
  });

  it("does not let a stale request open a menu later", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      const { container } = render(<StatStage />);
      requestStatFigureMenu();
      vi.setSystemTime(Date.now() + 5000);
      fireEvent.contextMenu(container.querySelector(".qzk-stage") as Element);
      expect(items()).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("disables both entries while there is no plot to copy", async () => {
    useApp.setState({ datasets: [{ ...DS, data: { ...DS.data, values: [[NaN, NaN], [NaN, NaN]], time: [1, 2] } }] });
    const { container } = render(<StatStage />);
    await screen.findByTestId("stat-stage-error");
    fireEvent.contextMenu(container.querySelector(".qzk-stage") as Element);
    requestStatFigureMenu();
    fireEvent.contextMenu(container.querySelector(".qzk-stage") as Element);
    const copy = await screen.findByRole("menuitem", { name: "Copy figure" });
    expect(copy).toHaveAttribute("aria-disabled", "true");
    expect(screen.getByRole("menuitem", { name: "Export figure…" })).toHaveAttribute("aria-disabled", "true");
  });
});
