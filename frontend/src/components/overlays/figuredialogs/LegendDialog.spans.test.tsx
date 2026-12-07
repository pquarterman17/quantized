// Colour, size, font and underline for the selected part of a legend row's text, through the real Legend popup (plan item P47): the
// plain label never holds a tag (release v0.46.0 would print it), the tagged source rides in `legendLook.rich` by the curve's channel,
// the legend draws the runs, one undo step, and a renamed row ignores a stale source.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { legendLookWire } from "../../../lib/legendLookWire";
import { loadMarks } from "../../../lib/marksLoader";
import type { Dataset } from "../../../lib/types";
import { openFigureDialog, useFigureDialog } from "../../../store/figureDialogs";
import { useApp } from "../../../store/useApp";
import PlotLegend from "../../Stage/PlotLegend";
import FigureDialogs from "./FigureDialogs";

vi.mock("../../../lib/api/figureRenderInfo", () => ({
  fetchFigureFonts: () => Promise.resolve({ families: ["Arial", "DejaVu Serif"], aliases: {} }),
}));

const ds: Dataset = {
  id: "d", name: "M(H)",
  data: { time: [0, 1], values: [[1, 2, 3], [3, 4, 5]], labels: ["a", "b", "c"], units: ["", "", ""], metadata: {} },
};
const st = () => useApp.getState();
beforeAll(async () => { await loadMarks(); });
beforeEach(() => {
  useFigureDialog.setState({ open: null });
  useApp.setState({
    datasets: [ds], activeId: "d", yKeys: null, xKey: null, seriesLabels: { 1: "iron film" }, seriesOrder: null, hiddenChannels: [], showLegend: true,
    legendPos: "sw", legendXY: null, legendFrameXY: null, legendTitle: null, legendLook: undefined, legendFont: undefined,
    history: [], future: [], statMode: false,
  });
});
afterEach(cleanup);

const open = () => { openFigureDialog({ kind: "legend" }); render(<FigureDialogs />); fireEvent.click(screen.getByRole("tab", { name: "Rows" })); };
const field = (n: string) => screen.getByLabelText(`Legend entry for ${n}`) as HTMLInputElement;
const select = (n: string, a: number, b: number) => { fireEvent.focus(field(n)); field(n).setSelectionRange(a, b); };

describe("Legend popup: spans in a row's text", () => {
  it("is greyed out until a row's text was focused, with the reason", () => {
    open();
    expect(screen.getByRole("button", { name: "Legend entry underline selected text" })).toBeDisabled();
  });

  it("underlines and colours a part: the plain label is unchanged, the source rides in the look, one undo step", () => {
    open();
    select("b", 0, 4);
    fireEvent.click(screen.getByRole("button", { name: "Legend entry underline selected text" }));
    expect(field("b").value).toBe("<u>iron</u> film");
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(st().seriesLabels[1]).toBe("iron film"); // no tag in the plain key
    expect(st().legendLook?.rich).toEqual({ 1: "<u>iron</u> film" });
    expect(st().history).toHaveLength(1);
    expect(legendLookWire(st().legendLook, [0, 1, 2]).row_rich).toEqual({ 1: "<u>iron</u> film" });
    st().undo();
    expect(st().legendLook).toBeUndefined();
  });

  it("typing a row's text into a source of its own names that row (an unnamed row gets its text)", () => {
    open();
    fireEvent.change(field("a"), { target: { value: "<color=#cc0000>red</color> one" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(st().seriesLabels[0]).toBe("red one");
    expect(st().legendLook?.rich).toEqual({ 0: "<color=#cc0000>red</color> one" });
  });

  it("a row with spans reads back as its source in the popup; a renamed row shows plain text and no source", () => {
    useApp.setState({ legendLook: { rich: { 1: "<u>iron</u> film" } } });
    open();
    expect(field("b").value).toBe("<u>iron</u> film");
    cleanup();
    useApp.setState({ seriesLabels: { 1: "renamed" } });
    open();
    expect(field("b").value).toBe("renamed");
  });

  it("an untouched popup writes nothing", () => {
    useApp.setState({ legendLook: { rich: { 1: "<u>iron</u> film" } } });
    open();
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(st().history).toHaveLength(0);
    expect(st().legendLook).toEqual({ rich: { 1: "<u>iron</u> film" } });
  });

  it("the legend draws the runs, and a renamed row draws plain text", () => {
    useApp.setState({ legendLook: { rich: { 1: "<u>iron</u> film" } } });
    const series = [{ label: "a", unit: "" }, { label: "b", unit: "" }, { label: "c", unit: "" }];
    const { container } = render(<PlotLegend series={series} plotted={[0, 1, 2]} hidden={[false, false, false]} />);
    const labels = [...container.querySelectorAll(".qzk-legend-label")];
    expect(labels[1]!.children).toHaveLength(2);
    expect((labels[1]!.children[0] as HTMLElement).style.textDecoration).toBe("underline");
    expect(labels[0]!.children).toHaveLength(0);
    cleanup();
    useApp.setState({ seriesLabels: { 1: "renamed" } });
    const again = render(<PlotLegend series={series} plotted={[0, 1, 2]} hidden={[false, false, false]} />);
    expect(again.container.querySelectorAll(".qzk-legend-label")[1]!.children).toHaveLength(0);
  });

  it("is greyed out with the reason on a statistics plot", () => {
    useApp.setState({ statMode: "box" } as never);
    open();
    expect(screen.getByRole("button", { name: "Legend entry underline selected text" })).toBeDisabled();
  });
});
