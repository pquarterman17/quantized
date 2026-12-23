// The selected layer's slider lines: the slider's ends are the limits the fit uses; typed limits are the value menu's limits (one
// thing); sliding writes what typing writes, as one Undo step; refusals and the "outside" mark; locked values; units.

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { useReflWorkspace } from "../../../store/reflWorkspace";
import { useReflWsView } from "../../../store/reflWsView";
import ModelPane from "./ModelPane";
import { loadModel, makeModel, polarizedData } from "./modelPane.testkit";
import { resetDragForTests } from "./reflWsDragState";
import { resetSlideForTests } from "./reflWsSlide";
import { end, resetUndoForTests, undo, useReflUndo } from "./reflWsUndo";

const model = () => useReflWorkspace.getState().model!;
const film = () => model().layers[1];
const steps = () => useReflUndo.getState().past.length;

beforeEach(() => {
  loadModel(makeModel({ data: polarizedData }));
  useReflWorkspace.getState().selectLayer("a");
  // The slider lines are for the values the fit moves: tick them (the box beside each number).
  for (const f of ["thickness", "sld", "roughness", "msld"] as const) useReflWorkspace.getState().updateLayerParam("a", f, { vary: true }, "S1");
  useReflWsView.setState({ magUnit: "sld" });
  resetUndoForTests();
  resetDragForTests();
  resetSlideForTests();
  end();
});
afterEach(cleanup);

const lines = () => within(screen.getByTestId("ws-sliders"));

describe("the selected layer opens into slider lines", () => {
  it("one line for every value the table shows, for the selected layer only", () => {
    render(<ModelPane />);
    const group = lines().getAllByRole("group");
    expect(group.map((g) => g.getAttribute("aria-label"))).toEqual(["Film thickness slider", "Film SLD slider", "Film roughness slider", "Film mSLD slider"]);
    expect(screen.getAllByTestId("ws-sliders")).toHaveLength(1);
  });

  it("the slider's ends are the limits the fit uses: grey, from the value, and never stored", () => {
    render(<ModelPane />);
    const lo = lines().getByLabelText("Film thickness lower limit");
    const hi = lines().getByLabelText("Film thickness upper limit");
    expect(lo).toHaveAttribute("placeholder", "50");
    expect(hi).toHaveAttribute("placeholder", "150");
    expect(lo).toHaveDisplayValue("");
    const slider = lines().getByLabelText("Film thickness slider", { selector: "input" }) as HTMLInputElement;
    expect([slider.min, slider.max]).toEqual(["50", "150"]);
    expect([film().thickness.min, film().thickness.max]).toEqual([null, null]); // nothing was stored
  });

  it("a typed limit replaces its side, and clearing the box removes it", async () => {
    const user = userEvent.setup();
    render(<ModelPane />);
    const hi = lines().getByLabelText("Film thickness upper limit");
    await user.type(hi, "250{Enter}");
    expect(film().thickness.max).toBe(250);
    expect(film().thickness.min).toBeNull();
    expect((lines().getByLabelText("Film thickness slider", { selector: "input" }) as HTMLInputElement).max).toBe("250");
    expect(lines().getByLabelText("Film thickness upper limit")).toHaveDisplayValue("250");
    await user.clear(hi);
    await user.keyboard("{Enter}");
    expect(film().thickness.max).toBeNull();
  });

  it("refuses a lower limit that is not below the upper one, in one sentence, and changes nothing", async () => {
    const user = userEvent.setup();
    render(<ModelPane />);
    await user.type(lines().getByLabelText("Film thickness lower limit"), "180{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("The lower limit must be below the upper limit.");
    expect(film().thickness.min).toBeNull();
  });

  it("a limit that leaves the value outside is kept, the value is marked, the sentence says what the fit does", async () => {
    const user = userEvent.setup();
    render(<ModelPane />);
    await user.type(lines().getByLabelText("Film thickness lower limit"), "120{Enter}");
    expect(film().thickness.min).toBe(120);
    expect(film().thickness.value).toBe(100); // nothing moved silently
    expect(lines().getByText("outside its limits")).toHaveAttribute("title", expect.stringMatching(/will not start/));
    expect(document.querySelector('[data-outside="true"]')).not.toBeNull();
  });
});

describe("sliding writes what typing writes", () => {
  it("one Undo step for a gesture, and Undo brings the value back; the box stays ticked", () => {
    render(<ModelPane />);
    const slider = lines().getByLabelText("Film thickness slider", { selector: "input" });
    fireEvent.pointerDown(slider);
    fireEvent.change(slider, { target: { value: "120" } });
    fireEvent.change(slider, { target: { value: "130" } });
    fireEvent.pointerUp(document);
    expect(film().thickness.value).toBe(130);
    expect(film().thickness.vary).toBe(true);
    expect(steps()).toBe(1);
    undo();
    expect(film().thickness.value).toBe(100);
  });

  it("Escape during the gesture puts the value back, leaves no step, and the rest of the gesture writes nothing", () => {
    render(<ModelPane />);
    const slider = lines().getByLabelText("Film thickness slider", { selector: "input" });
    fireEvent.pointerDown(slider);
    fireEvent.change(slider, { target: { value: "120" } });
    expect(film().thickness.value).toBe(120);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(film().thickness.value).toBe(100);
    expect(steps()).toBe(0);
    fireEvent.change(slider, { target: { value: "140" } });
    expect(film().thickness.value).toBe(100);
    fireEvent.pointerUp(document);
  });

  it("the keys: steps close together are one Undo step; Shift moves ten steps", () => {
    render(<ModelPane />);
    const slider = lines().getByLabelText("Film thickness slider", { selector: "input" }) as HTMLInputElement;
    fireEvent.change(slider, { target: { value: "101" } });
    fireEvent.change(slider, { target: { value: "102" } });
    expect(steps()).toBe(1);
    fireEvent.keyDown(slider, { key: "ArrowRight", shiftKey: true });
    expect(film().thickness.value).toBeGreaterThan(103);
    expect(steps()).toBe(1);
  });

  it("a value a constraint sets cannot be slid, and says why", () => {
    useReflWorkspace.getState().setConstraint({ id: "c1", target: "L1.thickness", expr: "L2.thickness * 2" });
    render(<ModelPane />);
    const slider = lines().getByLabelText("Film thickness slider", { selector: "input" });
    expect(slider).toBeDisabled();
    expect(slider).toHaveAttribute("title", expect.stringMatching(/constraint you wrote/));
  });

  it("the magnetic SLD is in the unit on show: ends, limits and value", () => {
    useReflWsView.setState({ magUnit: "kam" });
    useReflWorkspace.getState().updateLayerParam("a", "msld", { value: 1e-6 }, "S1");
    render(<ModelPane />);
    const slider = lines().getByLabelText("Film mSLD slider", { selector: "input" }) as HTMLInputElement;
    const shown = Number(slider.value);
    expect(shown).toBeGreaterThan(100); // kA/m, not 10^-6 A^-2
    expect(Number(slider.max)).toBeGreaterThan(shown);
    fireEvent.change(slider, { target: { value: String(Number(slider.max) / 2 + shown / 2) } });
    expect(film().msld.value).toBeGreaterThan(1e-6);
  });
});

describe("fitted and fixed values", () => {
  it("a fixed value has no line until asked for, and then a slider alone", async () => {
    useReflWorkspace.getState().updateLayerParam("a", "sld", { vary: false }, "S1");
    const user = userEvent.setup();
    render(<ModelPane />);
    expect(lines().queryByLabelText("Film SLD slider", { selector: "input" })).toBeNull();
    await user.click(screen.getByRole("button", { name: /Sliders for the fixed values of Film/ }));
    expect(lines().getByLabelText("Film SLD slider", { selector: "input" })).toBeInTheDocument();
    expect(lines().queryByLabelText("Film SLD lower limit")).toBeNull();
  });
  it("ticking the box changes only fitted or fixed: the limits and the number stay", async () => {
    const user = userEvent.setup();
    render(<ModelPane />);
    await user.type(lines().getByLabelText("Film thickness upper limit"), "250{Enter}");
    await user.click(screen.getByLabelText("Fit Film thickness"));
    expect(film().thickness).toMatchObject({ vary: false, value: 100, max: 250 });
    await user.click(screen.getByLabelText("Fit Film thickness"));
    expect(film().thickness).toMatchObject({ vary: true, value: 100, max: 250 });
  });
});
