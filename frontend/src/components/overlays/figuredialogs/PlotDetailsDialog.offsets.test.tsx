// Wave 53, a curve's own offset and factor, through the real popup: a double-click on the curve opens Format curves, "Offset" is changed, OK
// applies it as ONE undo step, and the store and the export request carry it. Where it cannot apply the fields are disabled WITH the reason.

import { fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type uPlot from "uplot";

import { usePlotStageActions } from "../../Stage/usePlotStageActions";
import { createFigureDocument } from "../../../lib/figureDocument";
import { buildFigureSpecFromDocument } from "../../../lib/figureSpec";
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
    metadata: { error_channels: { 0: 1 } },
  },
};

function fakePlot(over: HTMLElement): uPlot {
  return {
    over,
    data: [[0, 100, 200, 300], [10, 20, 150, 40], [10, 20, 300, 40]],
    series: [{}, { scale: "y" }, { scale: "y" }],
    scales: { x: {}, y: {} },
    posToVal: (px: number) => px,
    valToPos: (v: number) => v,
  } as unknown as uPlot;
}

let over: HTMLDivElement;
beforeEach(() => {
  over = document.createElement("div");
  over.getBoundingClientRect = () => ({ left: 100, top: 100, right: 500, bottom: 400 }) as DOMRect;
  document.body.appendChild(over);
  useFigureDialog.setState({ open: null });
  useApp.setState({
    ...defaultPlotView(), datasets: [DS], activeId: "d1", errKeys: {}, seriesStyles: {}, history: [], future: [],
    plotWindows: [], focusedWindowId: null, autoSeriesStyles: false,
  });
});
afterEach(() => over.remove());

/** Double-click the curve for `channel` on the Stage and mount the dialog host. */
async function openByDoubleClick(channel: number) {
  renderHook(() => usePlotStageActions({ current: fakePlot(over) }, null, null, undefined, [channel, 9]));
  over.dispatchEvent(new MouseEvent("dblclick", { bubbles: true, clientX: 300, clientY: 250 }));
  await waitFor(() => expect(useFigureDialog.getState().open).toEqual({ kind: "plotDetails", channel }));
  render(<FigureDialogs />);
  return screen.getByRole("dialog", { name: "Format curves" });
}
const tab = (name: string) => fireEvent.click(screen.getByRole("tab", { name }));
const apply = () => fireEvent.click(screen.getByRole("button", { name: "OK" })); // OK = apply and close
const styles = () => useApp.getState().seriesStyles;


describe("Format curves: Offset", () => {
  const type = (label: string, v: string) => {
    const el = screen.getByLabelText(label);
    fireEvent.change(el, { target: { value: v } });
    fireEvent.blur(el);
  };

  it("an offset and a factor are one undo step and reach the export request", async () => {
    await openByDoubleClick(0);
    tab("Offset");
    type("Y offset", "5");
    type("Y factor", "2");
    type("X offset", "0.5");
    apply();
    expect(styles()[0]).toMatchObject({ yOffset: 5, yFactor: 2, xOffset: 0.5 });
    useApp.getState().undo();
    expect(styles()[0]?.yOffset).toBeUndefined(); // the whole popup session was ONE step
    useApp.getState().redo();
    const st = useApp.getState();
    const view = { ...defaultPlotView(), yKeys: [0, 2], seriesStyles: st.seriesStyles };
    const spec = buildFigureSpecFromDocument(createFigureDocument({ id: "f", name: "F", datasetId: "d1", view }), DS, "f", { fmt: "svg" });
    expect(spec.curve_offsets).toEqual([{ x_offset: 0.5, y_factor: 2, y_offset: 5 }, {}]);
    expect(spec.dataset?.values[0][0]).toBe(1); // the data are the true values
  });

  it("a factor of 1 and an offset of 0 clear the key", async () => {
    useApp.setState({ seriesStyles: { 0: { yOffset: 3, yFactor: 4 } } });
    await openByDoubleClick(0);
    tab("Offset");
    type("Y offset", "0");
    type("Y factor", "1");
    apply();
    expect(styles()[0]?.yOffset).toBeUndefined();
    expect(styles()[0]?.yFactor).toBeUndefined();
  });

  it("a date curve's offset is in seconds, the axis' own unit; a factor has no meaning there and is disabled with the reason", async () => {
    const dated: Dataset = { ...DS, data: { ...DS.data, metadata: { ...DS.data.metadata, time_columns: { Other: "datetime" } } } };
    useApp.setState({ datasets: [dated] });
    await openByDoubleClick(2); // "Other" is a date column
    tab("Offset");
    const factor = screen.getByLabelText("Y factor") as HTMLInputElement;
    expect(factor.disabled).toBe(true);
    expect(factor.title).toMatch(/no meaning on a date or time axis/);
    expect((screen.getByLabelText("Y offset") as HTMLInputElement).title).toMatch(/many seconds/);
    type("Y offset", "86400");
    apply();
    expect(styles()[2]).toMatchObject({ yOffset: 86400 }); // a day, on the date axis
    const view = { ...defaultPlotView(), yKeys: [2], seriesStyles: useApp.getState().seriesStyles };
    const spec = buildFigureSpecFromDocument(createFigureDocument({ id: "f", name: "F", datasetId: "d1", view }), dated, "f", { fmt: "svg" });
    expect(spec.curve_offsets).toEqual([{ y_offset: 86400 }]); // the export shifts by the same seconds
    expect(spec.y_time).toBeUndefined(); // flag only: the server reads the flag
  });

  it("a waterfall is in charge: the fields are disabled with the reason", async () => {
    useApp.setState({ waterfall: 0.2 });
    await openByDoubleClick(0);
    tab("Offset");
    expect((screen.getByLabelText("Y offset") as HTMLInputElement).disabled).toBe(true);
    expect(screen.getAllByText(/waterfall is in charge/).length).toBeGreaterThan(0);
  });

  it("the SIMS decade offset of the curve is in charge of its Y only", async () => {
    useApp.setState({ seriesStyles: { 0: { logOffset: 2 } } });
    await openByDoubleClick(0);
    tab("Offset");
    expect((screen.getByLabelText("Y offset") as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByLabelText("X offset") as HTMLInputElement).disabled).toBe(false);
  });

  it("on a log axis the offset is in decades", async () => {
    useApp.setState({ yScale: "log" });
    await openByDoubleClick(0);
    tab("Offset");
    expect(screen.getByText("decades")).toBeTruthy();
  });
});
