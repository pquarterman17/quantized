// A plot, map or statistics stage in a desktop window of its own hears that window's presses and keys.
import { act, cleanup, fireEvent, render, renderHook } from "@testing-library/react";
import type uPlot from "uplot";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { markFocused } from "../../lib/focusedDoc";
import { beginLegendDrag, endLegendDrag, legendDrag } from "../../lib/legendDrag";
import { originKey } from "../../lib/originKeys";
import { RENAME_ACTIVE_EVENT } from "../../lib/renameActive";
import { armLegendDragTargets } from "../../store/legendDragTargets";
import { usePlotSelection } from "../../store/plotSelection";
import { useApp } from "../../store/useApp";
import { makeFakePlot, OVER } from "../../test/plotSelectionFixture";
import { openSecondWindow } from "../../test/secondWindow";
import { addFitTableLayer } from "../../store/fitTableAdd";
import { beginFitTableDrag, endFitTableDrag, focusedPlotArea } from "./fitTableDrag";
import { fitTableDrop } from "./graphDrop";
import { loadObjectMenus, withObjectMenus } from "./objectMenusLoader";
import PlotSelectionLayer from "./PlotSelectionLayer";
import StatOptionField from "./StatOptionField";
import { usePlotStageActions } from "./usePlotStageActions";

vi.mock("../../store/fitTableAdd", () => ({ addFitTableLayer: vi.fn() }));
vi.mock("./curveDoubleClick", () => ({ plotDoubleClick: () => undefined }));

let two: ReturnType<typeof openSecondWindow>;
beforeEach(() => {
  two = openSecondWindow();
  usePlotSelection.setState({ sel: null });
  useApp.setState({ selectedAnnotationId: null, selectedShapeId: null });
});
afterEach(() => {
  cleanup();
  endLegendDrag();
  two.close();
  document.body.innerHTML = "";
});

const fire = (target: EventTarget, type: string, extra: object = {}): Event => {
  const e = new two.win.Event(type, { bubbles: true, cancelable: true });
  Object.assign(e, extra);
  act(() => void target.dispatchEvent(e));
  return e;
};

describe("a plot in a second window", () => {
  // Runs first: the menus' module must not have loaded yet.
  it("drops a queued object menu on a press in that window", async () => {
    const run = vi.fn();
    withObjectMenus(run);
    fire(two.host, "pointerdown");
    await loadObjectMenus();
    await Promise.resolve();
    expect(run).not.toHaveBeenCalled();
  });

  it("selects the clicked curve", () => {
    const plot = makeFakePlot();
    two.host.appendChild(plot.stage); // adopted: the plot moved to the other window
    const halo = plot.stage.appendChild(two.win.document.createElement("div"));
    halo.getBoundingClientRect = plot.stage.getBoundingClientRect;
    render(<PlotSelectionLayer plotRef={{ current: plot.u as uPlot }} plotted={[0, 1]} tool="pointer" />, { container: halo });
    const at = { clientX: OVER.left + 20, clientY: OVER.top + 80 };
    fireEvent.mouseDown(plot.over, at);
    fireEvent.click(plot.over, at);
    expect(usePlotSelection.getState().sel).toEqual({ kind: "series", channel: 0 });
  });

  it("takes a double-click on the plot before uPlot re-fits", () => {
    const over = two.host.appendChild(two.win.document.createElement("div"));
    renderHook(() => usePlotStageActions({ current: { over } as unknown as uPlot }, null, null));
    const e = new two.win.MouseEvent("dblclick", { bubbles: true, cancelable: true });
    const stop = vi.spyOn(e, "stopPropagation");
    over.dispatchEvent(e);
    expect(stop).toHaveBeenCalled();
  });

  it("reorders curves by a legend row drag, and forgets the drag at its end", async () => {
    const setSeriesOrder = vi.fn();
    useApp.setState({ activeId: "d1", setSeriesOrder } as never);
    two.host.innerHTML = `<div class="qzk-legend"><div class="it" data-channel="1">b</div></div>`;
    const row = two.host.querySelector(".it")!;
    beginLegendDrag({ datasetId: "d1", channel: 0, plotted: [0, 1] });
    armLegendDragTargets();
    const transfer = { dataTransfer: { dropEffect: "" }, clientY: 5 };
    expect(fire(row, "dragover", transfer).defaultPrevented).toBe(true);
    fire(row, "drop", transfer);
    expect(setSeriesOrder).toHaveBeenCalledWith([1, 0]);
    fire(row, "dragend");
    expect(legendDrag()).toBeNull();
  });

  it("finds the focused graph's plot area there, for a fit table dragged onto it", () => {
    two.host.innerHTML = `<div class="qzk-stage"><div class="u-over"></div></div>`;
    two.host.querySelector<HTMLElement>(".u-over")!.getBoundingClientRect = () => ({ width: 300, height: 200 }) as DOMRect;
    expect(focusedPlotArea()).toEqual({ w: 300, h: 200 });
  });

  it("drops a fit table where the pointer is in that window", () => {
    two.host.innerHTML = `<div class="qzk-stage"><div class="u-over"></div></div>`;
    const over = two.host.querySelector<HTMLElement>(".u-over")!;
    over.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100 }) as DOMRect;
    two.win.document.elementFromPoint = () => over;
    beginFitTableDrag({ dataTransfer: { setData: () => undefined, effectAllowed: "" } as unknown as DataTransfer }, { sourceKey: "k", make: () => ({ rows: [["a"]], note: "" }) });
    fire(over, "dragover", { clientX: 7, clientY: 9 });
    fitTableDrop?.();
    endFitTableDrag();
    expect(addFitTableLayer).toHaveBeenCalledWith(expect.objectContaining({ drop: { x: 0.07, y: 0.09 }, area: expect.anything() }));
  });

  it("clears a stat option's refusal when focus moves to another option field there", () => {
    const { container } = render(
      <>
        <StatOptionField value={1} onValue={() => undefined} refusal={() => "no"} label="one" />
        <StatOptionField value={2} onValue={() => undefined} refusal={() => null} label="two" />
      </>,
      { container: two.host },
    );
    const [one, other] = Array.from(container.querySelectorAll("input"));
    fireEvent.change(one, { target: { value: "5" } });
    fireEvent.keyDown(one, { key: "Enter" });
    expect(container.querySelector("[role=alert]")).not.toBeNull();
    act(() => other.focus());
    expect(container.querySelector("[role=alert]")).toBeNull();
  });

  it("F2 asks about the window in use, not the row last focused in the main window", () => {
    document.body.innerHTML = `<div data-ds-id="main-row" tabindex="0"></div>`;
    document.querySelector<HTMLElement>("[data-ds-id]")!.focus();
    useApp.setState({ selectedIds: [], activeId: "active" });
    markFocused(two.win.document);
    let id: string | null = null;
    const hear = (e: Event) => (id = (e as CustomEvent<{ id: string }>).detail.id);
    window.addEventListener(RENAME_ACTIVE_EVENT, hear);
    originKey("f2");
    window.removeEventListener(RENAME_ACTIVE_EVENT, hear);
    expect(id).toBe("active");
  });
});
