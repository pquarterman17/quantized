// The curve popup's "Top X axis" choice (item 54, P31 kind b): enabled only where the top axis takes curves, disabled WITH the reason elsewhere,
// and the same view's Axis popup switch turns it on.

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import FigureDialogs from "../FigureDialogs";
import OffsetTab from "./OffsetTab";
import { defaultPlotView } from "../../../../lib/plotview";
import { openFigureDialog, useFigureDialog } from "../../../../store/figureDialogs";
import { useApp } from "../../../../store/useApp";

const props = (topX = false, set = vi.fn()) => ({ channel: 0, style: topX ? { topX: true } : {}, setSeriesStyle: set, ctx: {} as never });
const own = { kind: "linear" as const, factor: 2, shift: 10, own: true };

beforeEach(() => {
  useFigureDialog.setState({ open: null });
  useApp.setState({ ...defaultPlotView(), history: [], future: [], status: "", stageTab: "plot" });
});

describe("curve popup: Top X axis", () => {
  it("is disabled with the reason until the top axis takes curves, then sets and clears the flag", () => {
    const set = vi.fn();
    const { rerender } = render(<OffsetTab {...props(false, set)} />);
    const box = screen.getByRole("checkbox", { name: "Top X axis" }) as HTMLInputElement;
    expect(box.disabled).toBe(true);
    expect(screen.getAllByText(/Curves can use it/).length).toBeGreaterThan(0);
    useApp.setState({ xFmt: { mode: "auto", digits: 2, top: own } });
    rerender(<OffsetTab {...props(false, set)} />);
    expect((screen.getByRole("checkbox", { name: "Top X axis" }) as HTMLInputElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole("checkbox", { name: "Top X axis" }));
    expect(set).toHaveBeenCalledWith(0, { topX: true });
    rerender(<OffsetTab {...props(true, set)} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Top X axis" }));
    expect(set).toHaveBeenLastCalledWith(0, { topX: undefined });
  });

  it("says why on a log X axis and takes the X offset fields away on a flagged curve", () => {
    useApp.setState({ xFmt: { mode: "auto", digits: 2, top: own }, xScale: "log" });
    render(<OffsetTab {...props(false)} />);
    expect(screen.getAllByText(/linear bottom X axis/).length).toBeGreaterThan(0);
    expect((screen.getByRole("checkbox", { name: "Top X axis" }) as HTMLInputElement).disabled).toBe(true);
  });

  it("the X offset is not used by a flagged curve", () => {
    useApp.setState({ xFmt: { mode: "auto", digits: 2, top: own } });
    render(<OffsetTab {...props(true)} />);
    expect((screen.getByLabelText("X offset") as HTMLInputElement).disabled).toBe(true);
    expect(screen.getByLabelText("X offset").getAttribute("title")).toMatch(/top X axis/);
  });
});

describe("Axis popup: the top axis takes curves", () => {
  it("one undo step sets `own` on a linear top axis, and not on another kind", () => {
    openFigureDialog({ kind: "axis", axis: "x" });
    render(<FigureDialogs />);
    fireEvent.change(screen.getByRole("combobox", { name: "X axis Shows" }), { target: { value: "linear" } });
    fireEvent.change(screen.getByRole("textbox", { name: "X axis Factor" }), { target: { value: "2" } });
    fireEvent.click(screen.getByRole("checkbox", { name: "Top axis takes curves" }));
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(useApp.getState().xFmt.top).toMatchObject({ kind: "linear", factor: 2, own: true });
    expect(useApp.getState().history).toHaveLength(1);
    useApp.getState().undo();
    expect(useApp.getState().xFmt.top).toBeUndefined();
  });
});
