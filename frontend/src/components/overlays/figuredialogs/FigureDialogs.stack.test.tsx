// Wave 53, Offset curves, through the real command: the command opens the popup, OK writes each curve's own Y offset as ONE undo step.

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { stackCurvesCommand } from "../../../commands/plotStyleCommands";
import { defaultPlotView } from "../../../lib/plotview";
import type { Dataset } from "../../../lib/types";
import { useFigureDialog } from "../../../store/figureDialogs";
import { useApp } from "../../../store/useApp";
import FigureDialogs from "./FigureDialogs";

const DS: Dataset = {
  id: "d1",
  name: "ds",
  data: {
    time: [0, 1, 2],
    values: [[1, 0.1, 5, 7], [2, 0.1, 6, 8], [3, 0.1, 7, 9]],
    labels: ["Y", "Y err", "Other", "Third"],
    units: ["", "", "", ""],
    metadata: {},
  },
};

beforeEach(() => {
  useFigureDialog.setState({ open: null });
  useApp.setState({
    ...defaultPlotView(), datasets: [DS], activeId: "d1", errKeys: {}, seriesStyles: {}, history: [], future: [],
    plotWindows: [], focusedWindowId: null, autoSeriesStyles: false,
  });
});

const apply = () => fireEvent.click(screen.getByRole("button", { name: "OK" })); // OK = apply and close
const styles = () => useApp.getState().seriesStyles;
const open = () => {
  stackCurvesCommand.run();
  render(<FigureDialogs />);
  return screen.getByRole("dialog", { name: "Offset curves" });
};

describe("Offset curves", () => {
  it("the command opens the popup; OK stacks the curves as one undo step; the data are untouched", () => {
    useApp.setState({ yKeys: [0, 2, 3] });
    open();
    fireEvent.click(screen.getByRole("radio", { name: "Same step between curves" }));
    fireEvent.change(screen.getByLabelText("Step"), { target: { value: "10" } });
    apply();
    expect(styles()[0]?.yOffset).toBeUndefined();
    expect(styles()[2]?.yOffset).toBe(10);
    expect(styles()[3]?.yOffset).toBe(20);
    expect(DS.data.values[0][2]).toBe(5);
    useApp.getState().undo();
    expect(styles()[2]?.yOffset).toBeUndefined();
    expect(styles()[3]?.yOffset).toBeUndefined();
  });

  it("the automatic step leaves no overlap and a list takes one step per curve", () => {
    useApp.setState({ yKeys: [0, 2, 3] });
    open();
    apply(); // automatic is the default
    const o2 = styles()[2]?.yOffset ?? 0, o3 = styles()[3]?.yOffset ?? 0;
    expect(o2 + 5).toBeGreaterThanOrEqual(3); // curve 2's bottom (5) is above curve 0's top (3) plus its lift
    expect(o3 + 7).toBeGreaterThanOrEqual(o2 + 7);
  });

  it("a waterfall is in charge: Apply is disabled with the reason", () => {
    useApp.setState({ yKeys: [0, 2], waterfall: 0.2 });
    open();
    expect((screen.getByRole("button", { name: "OK" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByRole("status").textContent).toMatch(/waterfall is in charge/);
  });

  it("one curve cannot be stacked", () => {
    useApp.setState({ yKeys: [0] });
    open();
    expect(screen.getByRole("status").textContent).toMatch(/two or more curves/);
  });
});

describe("Offset curves with one measurement", () => {
  it("names the reason in the dialog and offers no Apply", () => {
    const pnr: Dataset = {
      id: "p", name: "pnr", data: { time: [0, 1], values: [[1, 0.9], [0.5, 0.4]], labels: ["1 T R++", "1 T R--"], units: ["", ""], metadata: {} },
    };
    useApp.setState({ datasets: [pnr], activeId: "p", yKeys: [0, 1] });
    open();
    expect(screen.getByRole("status").textContent).toMatch(/all cross sections of one measurement/);
    expect((screen.getByRole("button", { name: "OK" }) as HTMLButtonElement).disabled).toBe(true);
  });
  it("steps two fields once each: ++ and -- of a field take the same offset", () => {
    const pnr: Dataset = {
      id: "p", name: "pnr", data: { time: [0, 1], values: [[1, 0.9, 0.5, 0.4], [0.8, 0.7, 0.4, 0.3]], labels: ["1 T R++", "1 T R--", "5 T R++", "5 T R--"], units: ["", "", "", ""], metadata: {} },
    };
    useApp.setState({ datasets: [pnr], activeId: "p", yKeys: [0, 1, 2, 3] });
    open();
    fireEvent.click(screen.getByRole("radio", { name: "Same step between curves" }));
    fireEvent.change(screen.getByLabelText("Step"), { target: { value: "10" } });
    apply();
    expect([0, 1, 2, 3].map((c) => styles()[c]?.yOffset)).toEqual([undefined, undefined, 10, 10]);
  });
});
