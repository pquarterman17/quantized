// Drag-to-axis (#49): a Channels card row is a draggable channel chip that
// encodes a CHANNEL_DND payload other drop targets (AxisDropZones) decode.
// The click-driven axis assignment (Select/checkbox/Y2 pill) is exercised
// elsewhere; this file covers only the new drag affordance.

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ChannelsCard from "./ChannelsCard";
import { CHANNEL_DND, decodeChannelDrag } from "../../lib/dragaxis";
import type { Dataset, DataStruct } from "../../lib/types";
import { useApp } from "../../store/useApp";

const DATA: DataStruct = {
  time: [0, 1, 2],
  values: [
    [1, 10],
    [2, 20],
    [3, 30],
  ],
  labels: ["Field", "Moment"],
  units: ["Oe", "emu"],
  metadata: {},
};

const dataset: Dataset = { id: "d1", name: "run", data: DATA };

beforeEach(() => {
  useApp.setState({
    xKey: null,
    yKeys: null,
    y2Keys: null,
    errKeys: {},
    waterfall: 0,
    waterfallDx: 0,
    history: [],
  });
});

describe("ChannelsCard: the last curve", () => {
  it("unticking the only plotted channel keeps it and says why", () => {
    useApp.setState({ yKeys: [1], status: "" });
    render(<ChannelsCard active={dataset} />);
    fireEvent.click(screen.getByRole("checkbox", { name: /Moment/ }));
    expect(useApp.getState().yKeys).toEqual([1]);
    expect(useApp.getState().status).toMatch(/only curve/);
  });
});

describe("ChannelsCard drag-to-axis (#49)", () => {
  it("makes a channel row draggable and encodes its CHANNEL_DND payload", () => {
    const { container } = render(<ChannelsCard active={dataset} />);
    const label = container.querySelector(".qz-check")!;
    expect(label).toHaveAttribute("draggable", "true");

    const setData = vi.fn();
    fireEvent.dragStart(label, { dataTransfer: { setData, effectAllowed: "" } });
    expect(setData).toHaveBeenCalledTimes(1);
    const [type, raw] = setData.mock.calls[0] as [string, string];
    expect(type).toBe(CHANNEL_DND);
    // xKey=null (auto, the dataset's own time column) — both channels render
    // as rows; the first is channel 0 ("Field").
    expect(decodeChannelDrag(raw)).toEqual({ datasetId: "d1", channel: 0 });
  });

  it("skips the current X channel (no chip renders for it, matching the checkbox list)", () => {
    useApp.setState({ xKey: 0 });
    const { container } = render(<ChannelsCard active={dataset} />);
    const labels = Array.from(container.querySelectorAll(".qz-check")).map((el) => el.textContent);
    expect(labels.join(" ")).not.toContain("Field");
    expect(labels.join(" ")).toContain("Moment");
  });
});

describe("ChannelsCard legend-label source (MAIN #33)", () => {
  const withRows = (): Dataset => ({
    id: "d1",
    name: "multi.csv",
    data: {
      time: [1, 2],
      values: [
        [1, 2, 3],
        [4, 5, 6],
      ],
      labels: ["10 Oe", "50 Oe", "100 Oe"],
      units: ["", "", ""],
      metadata: {
        label_rows: [
          { index: 0, role: "label", x: "Temp", cells: ["M1", "M2", "M3"] },
          { index: 2, role: "label", x: "", cells: ["NbAu-1", "", "NbAu-3"] },
          { index: 3, role: "header", x: "", cells: ["10 Oe", "50 Oe", "100 Oe"] },
        ],
      },
    },
  });

  function sourceSelect(): HTMLSelectElement {
    const row = screen.getByText("Legend from").closest("div");
    return row?.querySelector("select") as HTMLSelectElement;
  }

  it("is hidden for a dataset with no alternative header rows", () => {
    const plain: Dataset = {
      id: "d1",
      name: "plain.csv",
      data: {
        time: [1],
        values: [[1, 2]],
        labels: ["A", "B"],
        units: ["", ""],
        metadata: {},
      },
    };
    useApp.setState({ datasets: [plain], activeId: "d1" });
    render(<ChannelsCard active={plain} />);
    expect(screen.queryByText("Legend from")).not.toBeInTheDocument();
  });

  it("offers each preserved row, previewing its own content", () => {
    const ds = withRows();
    useApp.setState({ datasets: [ds], activeId: "d1", seriesLabels: {} });
    render(<ChannelsCard active={ds} />);
    expect(screen.getByRole("option", { name: "M1, M2, M3" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: /NbAu-1, NbAu-3/ })).toBeInTheDocument();
  });

  it("applies a chosen row as the legend labels", () => {
    const ds = withRows();
    useApp.setState({ datasets: [ds], activeId: "d1", seriesLabels: {} });
    render(<ChannelsCard active={ds} />);
    fireEvent.change(sourceSelect(), { target: { value: "0" } });
    expect(useApp.getState().seriesLabels).toEqual({ 0: "M1", 1: "M2", 2: "M3" });
  });

  it("leaves a channel alone when its cell is blank", () => {
    // A sparse descriptive row must not blank a real parser-derived label.
    const ds = withRows();
    useApp.setState({ datasets: [ds], activeId: "d1", seriesLabels: {} });
    render(<ChannelsCard active={ds} />);
    fireEvent.change(sourceSelect(), { target: { value: "2" } });
    expect(useApp.getState().seriesLabels).toEqual({ 0: "NbAu-1", 2: "NbAu-3" });
  });
});

// Origin's waterfall has an X offset as well as a Y one. The X field sits
// beside the Waterfall slider, in the same % units, and one typed value is
// ONE undo entry (the field commits per keystroke; focus/blur bound the run).
describe("ChannelsCard waterfall X offset", () => {
  it("renders an X offset field (percent of the x-range) with a one-sentence tooltip", () => {
    render(<ChannelsCard active={dataset} />);
    const field = screen.getByRole("textbox", { name: "Waterfall X offset" });
    expect(field).toHaveValue("0");
    const tip = field.closest("[title]")?.getAttribute("title") ?? "";
    expect(tip).toMatch(/^[^.]+\.$/); // one short sentence
  });

  it("writes the step as a fraction, negative too, as one undo entry per typed value", () => {
    render(<ChannelsCard active={dataset} />);
    const field = screen.getByRole("textbox", { name: "Waterfall X offset" });
    fireEvent.focus(field);
    fireEvent.change(field, { target: { value: "-" } });
    fireEvent.change(field, { target: { value: "-2" } });
    fireEvent.change(field, { target: { value: "-25" } });
    fireEvent.blur(field);
    expect(useApp.getState().waterfallDx).toBe(-0.25);
    expect(useApp.getState().history.map((h) => h.label)).toEqual(["change waterfall X offset"]);
    fireEvent.focus(field);
    fireEvent.change(field, { target: { value: "10" } });
    fireEvent.blur(field);
    expect(useApp.getState().waterfallDx).toBe(0.1);
    expect(useApp.getState().history).toHaveLength(2);
  });
});

describe("ChannelsCard waterfall slider (live check)", () => {
  it("one slider gesture is one undo step, however many steps it moves", () => {
    render(<ChannelsCard active={dataset} />);
    const slider = screen.getByRole("slider", { name: "Waterfall" });
    fireEvent.focus(slider);
    for (const v of ["5", "10", "15", "20"]) fireEvent.change(slider, { target: { value: v } });
    expect(useApp.getState().waterfall).toBe(0.2);
    expect(useApp.getState().history.map((h) => h.label)).toEqual(["change waterfall offset"]);
    fireEvent.pointerDown(slider); // a new drag is a new step
    fireEvent.change(slider, { target: { value: "40" } });
    expect(useApp.getState().history).toHaveLength(2);
    useApp.getState().undo();
    expect(useApp.getState().waterfall).toBe(0.2);
  });
});

describe("ChannelsCard layout + error consistency (figures-audit #10/#14)", () => {
  const withErr: Dataset = {
    id: "d2",
    name: "mt",
    data: { ...DATA, values: DATA.values.map((r) => [...r, 0.1]), labels: ["Moment", "Resistance", "Moment err"], units: ["emu", "Ohm", "emu"] },
    errorRoles: [{ channel: 2, target: 0, axis: "y", side: "both" }],
  };

  it("gives each channel name its own line and names every control uniquely", () => {
    render(<ChannelsCard active={dataset} />);
    const type = screen.getByRole("combobox", { name: "Moment modeling type" });
    expect(screen.getByRole("combobox", { name: "Field modeling type" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Moment column role" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Moment Y axis" })).toBeInTheDocument();
    // The name's label and the selects no longer share a flex line.
    const name = screen.getByText("Moment (emu)", { selector: "span" });
    expect(name.closest("label")?.parentElement).not.toBe(type.parentElement);
  });

  it("shows the error the dataset's roles actually draw, and a pick writes the roles too", () => {
    useApp.setState({ datasets: [withErr], activeId: "d2" });
    render(<ChannelsCard active={withErr} />);
    const pick = screen.getByRole("combobox", { name: "Moment error column" }) as HTMLSelectElement;
    expect(pick.value).toBe("2"); // was "± none" while the role drew the bars
    fireEvent.change(pick, { target: { value: "" } });
    expect(useApp.getState().datasets[0].errorRoles).toEqual([]);
    expect(useApp.getState().errKeys[0]).toBeUndefined();
    expect(useApp.getState().history).toHaveLength(1); // one pick, one undo step
  });

  it("a pick that changes BOTH the legacy key and the roles is still one undo step", () => {
    // A restored session: a legacy pick of column 1 and no role binding.
    const legacy: Dataset = { ...withErr, errorRoles: [] };
    useApp.setState({ datasets: [legacy], activeId: "d2", errKeys: { 0: 1 } });
    render(<ChannelsCard active={legacy} />);
    fireEvent.change(screen.getByRole("combobox", { name: "Moment error column" }), { target: { value: "2" } });
    expect(useApp.getState().errKeys[0]).toBe(2);
    expect(useApp.getState().datasets[0].errorRoles).toEqual([{ channel: 2, target: 0, axis: "y", side: "both" }]);
    expect(useApp.getState().history).toHaveLength(1);
    useApp.getState().undo();
    expect(useApp.getState().errKeys[0]).toBe(1);
    expect(useApp.getState().datasets[0].errorRoles).toEqual([]);
  });
});

describe("ChannelsCard waterfall slider labelling (UX9-D)", () => {
  it("names the unit and hints that the Y axis reads offset values once stacked", () => {
    render(<ChannelsCard active={dataset} />);
    expect(screen.getByText("0% of range")).toBeInTheDocument();
    expect(screen.queryByTestId("waterfall-axis-hint")).toBeNull();
    fireEvent.change(screen.getByRole("slider", { name: "Waterfall" }), { target: { value: "30" } });
    expect(screen.getByText("30% of range")).toBeInTheDocument();
    expect(screen.getByTestId("waterfall-axis-hint")).toHaveTextContent(/offset values/);
  });

  it("says a log axis lifts by a factor, and only there", () => {
    useApp.setState({ yScale: "log", waterfall: 0.3 });
    const { unmount } = render(<ChannelsCard active={dataset} />);
    expect(screen.getByTestId("waterfall-axis-hint")).toHaveTextContent(/log axis a curve is lifted by a factor/);
    unmount();
    useApp.setState({ yScale: "linear", waterfall: 0.3 });
    render(<ChannelsCard active={dataset} />);
    expect(screen.getByTestId("waterfall-axis-hint")).not.toHaveTextContent(/log axis/);
  });
});
