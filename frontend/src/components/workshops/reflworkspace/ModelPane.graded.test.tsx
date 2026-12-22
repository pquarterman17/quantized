// Graded (spline) layers in the model pane: the editor's knots, interpolation, absorption and knot
// positions, the reasons the backend would refuse a profile, and the knots as fit parameters with the slab
// values' controls. (Ported from the old window's LayerTable.graded and ReflectivityPanel graded tests.)

import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { useReflWorkspace } from "../../../store/reflWorkspace";
import { gradedFitBlock } from "../reflectivity/reflGraded";
import { TEST_PRESETS } from "../reflectivity/reflFit.testkit";
import ModelPane from "./ModelPane";
import { loadModel, makeModel } from "./modelPane.testkit";
import { compile } from "./reflWsCompile";
import { toModelLayers } from "./reflWsModelOps";
import type { WsGradedProfile } from "./reflWsTypes";

const model = () => useReflWorkspace.getState().model!;
const film = () => model().layers.find((l) => l.id === "a")!;
const THREE: WsGradedProfile = { knots: [2e-6, 4e-6, 6e-6], method: "pchip" };

function withGraded(graded: WsGradedProfile): void {
  const m = makeModel();
  loadModel({ ...m, layers: m.layers.map((l) => (l.id === "a" ? { ...l, graded } : l)) });
}

afterEach(cleanup);

/** A graded layer's editor is opened with its wave button (a loaded model starts with it closed). */
const open = () => fireEvent.click(screen.getByRole("button", { name: "Graded profile of Film" }));

describe("what a layer may be graded", () => {
  beforeEach(() => loadModel());
  it("offers a graded profile for film layers only", () => {
    render(<ModelPane />);
    expect(screen.queryByRole("button", { name: "Make graded: Air" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Make graded: Silicon" })).toBeNull();
    expect(screen.getByRole("button", { name: "Make graded: Film" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Make graded: Cap" })).toBeTruthy();
  });
});

describe("the graded editor", () => {
  it("edits the knots and the interpolation", async () => {
    withGraded({ knots: [2e-6, 6e-6], method: "pchip" });
    render(<ModelPane />);
    open();
    const knots = await screen.findByRole("textbox", { name: "Layer 1 SLD knots" });
    expect(knots).toHaveValue("2, 6");
    fireEvent.change(knots, { target: { value: "2, 3, 6" } });
    expect(film().graded).toEqual({ knots: [2e-6, 3e-6, 6e-6], method: "pchip" });
    fireEvent.change(screen.getByRole("combobox", { name: "Layer 1 interpolation" }), { target: { value: "linear" } });
    expect(film().graded).toEqual({ knots: [2e-6, 3e-6, 6e-6], method: "linear" });
  });

  it("keeps an unparseable knot list local and says why", async () => {
    withGraded({ knots: [2e-6, 6e-6], method: "pchip" });
    render(<ModelPane />);
    open();
    const knots = await screen.findByRole("textbox", { name: "Layer 1 SLD knots" });
    fireEvent.change(knots, { target: { value: "2" } });
    expect(knots).toHaveValue("2");
    expect(screen.getByRole("alert")).toHaveTextContent("Enter at least two numbers.");
    expect(film().graded?.knots).toEqual([2e-6, 6e-6]);
  });

  it("switches absorption on with one value per knot, edits them in 10⁻⁶ units, and switches them off", async () => {
    withGraded(THREE);
    render(<ModelPane />);
    open();
    const toggle = await screen.findByRole("checkbox", { name: "Layer 1 absorption" });
    expect(screen.queryByRole("textbox", { name: "Layer 1 absorption knots" })).toBeNull();
    fireEvent.click(toggle);
    expect(film().graded).toEqual({ ...THREE, isld: [0, 0, 0] });
    fireEvent.change(await screen.findByRole("textbox", { name: "Layer 1 absorption knots" }), { target: { value: "0.01, 0, 0.02" } });
    expect(film().graded).toEqual({ ...THREE, isld: [1e-8, 0, 2e-8] });
    fireEvent.click(screen.getByRole("checkbox", { name: "Layer 1 absorption" }));
    expect(film().graded).toEqual(THREE);
  });

  it("defaults to evenly spaced knots, takes custom positions and resets them", async () => {
    withGraded(THREE);
    render(<ModelPane />);
    open();
    const field = await screen.findByRole("textbox", { name: "Layer 1 knot positions" });
    expect(field).toHaveValue("");
    expect(screen.getByRole("button", { name: "Layer 1 evenly spaced" })).toBeDisabled();
    fireEvent.change(field, { target: { value: "0, 0.25, 1" } });
    expect(film().graded).toEqual({ ...THREE, positions: [0, 0.25, 1] });
    fireEvent.click(screen.getByRole("button", { name: "Layer 1 evenly spaced" }));
    expect(film().graded).toEqual(THREE);
  });

  it("keeps a position list that is not numbers local and says why", async () => {
    withGraded(THREE);
    render(<ModelPane />);
    open();
    const field = await screen.findByRole("textbox", { name: "Layer 1 knot positions" });
    fireEvent.change(field, { target: { value: "0, half, 1" } });
    expect(field).toHaveValue("0, half, 1");
    expect(screen.getByRole("alert")).toHaveTextContent("Enter positions as numbers from 0 to 1.");
    expect(film().graded).toEqual(THREE);
  });

  it.each([
    [{ positions: [0, 0.6, 0.3] }, "Layer 1's knot positions must be strictly increasing."],
    [{ positions: [0, 0.5, 1.5] }, "Layer 1's knot positions must lie within 0 to 1."],
    [{ positions: [0, 1] }, "Layer 1 needs one knot position per knot (3)."],
    [{ isld: [0, 1e-8] }, "Layer 1 needs an absorption value for every knot or for none."],
  ])("says what the backend would refuse: %o", async (extra, message) => {
    withGraded({ ...THREE, ...extra });
    render(<ModelPane />);
    open();
    expect(await screen.findByRole("alert")).toHaveTextContent(message);
  });
});

describe("the knots as fit parameters", () => {
  it("are fixed at first, can be freed with bounds, and a value typed there is the model's knot", async () => {
    withGraded({ knots: [2e-6, 6e-6], method: "pchip" });
    render(<ModelPane />);
    open();
    const group = await screen.findByRole("group", { name: "Knots of Film" });
    expect(group).toBeTruthy();
    const names = () => compile(model()).params.filter((p) => p.name.startsWith("L1.knot")).map((p) => [p.name, p.vary]);
    expect(names()).toEqual([["L1.knot0.sld", false], ["L1.knot1.sld", false]]);
    expect(screen.getByLabelText("Film knot 2 SLD minimum")).toBeDisabled();

    fireEvent.click(screen.getByRole("button", { name: "Film knot 2 SLD fixed" }));
    expect(names()[1]).toEqual(["L1.knot1.sld", true]);
    expect(screen.getByLabelText("Film knot 2 SLD minimum")).toBeEnabled();
    fireEvent.change(screen.getByLabelText("Film knot 2 SLD maximum"), { target: { value: "9" } });
    fireEvent.blur(screen.getByLabelText("Film knot 2 SLD maximum"));
    expect(compile(model()).params.find((p) => p.name === "L1.knot1.sld")).toMatchObject({ vary: true, max: 9e-6 });

    fireEvent.change(screen.getByLabelText("Film knot 2 SLD value"), { target: { value: "8" } });
    fireEvent.blur(screen.getByLabelText("Film knot 2 SLD value"));
    expect(film().graded?.knots).toEqual([2e-6, 8e-6]);
    expect(await screen.findByRole("textbox", { name: "Layer 1 SLD knots" })).toHaveValue("2, 8");
  });

  it("offer absorption knot rows once the layer's absorption is on", async () => {
    withGraded(THREE);
    render(<ModelPane />);
    open();
    expect(screen.queryByLabelText("Film knot 1 absorption value")).toBeNull();
    fireEvent.click(await screen.findByRole("checkbox", { name: "Layer 1 absorption" }));
    for (const j of [1, 2, 3]) expect(screen.getByLabelText(`Film knot ${j} absorption value`)).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Film knot 3 absorption value"), { target: { value: "0.02" } });
    fireEvent.blur(screen.getByLabelText("Film knot 3 absorption value"));
    expect(film().graded?.isld).toEqual([0, 0, 2e-8]);
    expect(compile(model()).params.map((p) => p.name)).toContain("L1.knot2.isld");
  });
});

describe("a graded layer the fit cannot slice", () => {
  it("is refused before it is sent, with the reason", () => {
    withGraded(THREE);
    act(() => useReflWorkspace.getState().updateLayerParam("a", "thickness", { value: 0 }));
    expect(gradedFitBlock(toModelLayers(model().layers, TEST_PRESETS, "neutron"))).toBe("Graded layer 1 needs a thickness above 0 Å to fit.");
  });
});
