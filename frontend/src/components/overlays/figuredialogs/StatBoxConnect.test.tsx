// The Connect and Curve tabs of the box popup through the real dialog host (plan item 53, S19, S20): the connect line is the plot's (saved
// on the `*` look, disabled under "this group" with the reason), one undo step, a group-by column hides the points-of-one-row choice with the
// reason, and the curve is a group's.

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { normalizeBoxLooks } from "../../../lib/boxLook";
import { defaultPlotView } from "../../../lib/plotview";
import { useFigureDialog } from "../../../store/figureDialogs";
import { useApp } from "../../../store/useApp";
import FigureDialogs from "./FigureDialogs";

vi.mock("../../Stage/statRender", async (importOriginal) => ({ ...(await importOriginal<typeof import("../../Stage/statRender")>()), draw: () => undefined }));

const looks = () => normalizeBoxLooks(useApp.getState().statMarks.box?.seriesLooks);

beforeEach(() => {
  useFigureDialog.setState({ open: { kind: "statBox", label: "B" } });
  useApp.setState({ ...defaultPlotView(), statMarks: {}, statPicks: {}, history: [], future: [] });
});

describe("Connect tab", () => {
  it("is the plot's: disabled under this group with the reason, saved on * with All groups, one undo step", () => {
    render(<FigureDialogs />);
    fireEvent.click(screen.getByRole("tab", { name: "Connect" }));
    expect(screen.getByLabelText("Connect line through")).toBeDisabled();
    expect(screen.getByText(/belongs to the whole plot/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Apply to"), { target: { value: "all" } });
    fireEvent.change(screen.getByLabelText("Connect line through"), { target: { value: "percentile" } });
    const width = screen.getByLabelText("Connect width");
    fireEvent.change(width, { target: { value: "3" } });
    fireEvent.blur(width);
    expect(looks()).toBeUndefined();
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(looks()).toEqual({ "*": { connect: { what: "percentile", p: 90, width: 3 } } });
    expect(useApp.getState().history).toHaveLength(1);
    useApp.getState().undo();
    expect(looks()).toBeUndefined();
  });

  it("offers the points of one row only where the groups are columns, and says why not", () => {
    useApp.setState({ statPicks: { cols: { group: [0, "g"], group2: null, value: [1, "v"], facet: null, color: null } } as never });
    render(<FigureDialogs />);
    fireEvent.click(screen.getByRole("tab", { name: "Connect" }));
    fireEvent.change(screen.getByLabelText("Apply to"), { target: { value: "all" } });
    const options = Array.from(screen.getByLabelText("Connect line through").querySelectorAll("option")).map((o) => o.value);
    expect(options).toEqual(["none", "mean", "median", "percentile"]);
    expect(screen.getByText(/rows of a group-by column each belong to one group/)).toBeInTheDocument();
  });
});

describe("Curve tab", () => {
  it("saves the curve of one group; its fields wait for a kind", () => {
    render(<FigureDialogs />);
    fireEvent.click(screen.getByRole("tab", { name: "Curve" }));
    expect(screen.getByLabelText("Curve width")).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Curve beside the box"), { target: { value: "kernel" } });
    fireEvent.change(screen.getByLabelText("Curve colour"), { target: { value: "#aa3300" } });
    fireEvent.click(screen.getByRole("button", { name: "OK" }));
    expect(looks()).toEqual({ B: { curve: { kind: "kernel", color: "#aa3300" } } });
    expect(useApp.getState().history).toHaveLength(1);
  });
});
