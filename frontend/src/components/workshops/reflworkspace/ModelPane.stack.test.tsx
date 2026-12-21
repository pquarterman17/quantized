import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { useReflWorkspace } from "../../../store/reflWorkspace";
import ModelPane from "./ModelPane";
import { layerIds, loadModel, makeModel } from "./modelPane.testkit";
import { toFriendly, toWire } from "./modelPaneView";

const model = () => useReflWorkspace.getState().model!;
const stackLayer = (id: string) => document.querySelector<SVGGElement>(`svg [data-layer-id="${id}"]`)!;

beforeEach(() => loadModel());
afterEach(cleanup);

describe("ModelPane stack picture", () => {
  it("click selects the layer and its table row", () => {
    render(<ModelPane />);
    fireEvent.pointerDown(stackLayer("b"), { pointerId: 1, clientY: 0 });
    fireEvent.pointerUp(stackLayer("b"), { pointerId: 1, clientY: 0 });
    expect(useReflWorkspace.getState().selectedLayerId).toBe("b");
    expect(screen.getByLabelText("Name of Cap").closest("tr")).toHaveAttribute("aria-selected", "true");
    expect(layerIds()).toEqual(["amb", "a", "b", "sub"]);
  });

  it("dragging a film past its neighbour reorders it and its settings follow", () => {
    render(<ModelPane />);
    useReflWorkspace.getState().updateLayerParam("a", "thickness", { vary: true, min: 50, max: 150 });
    const g = stackLayer("a");
    fireEvent.pointerDown(g, { pointerId: 1, clientY: 100 });
    fireEvent.pointerMove(g, { pointerId: 1, clientY: 170 });
    fireEvent.pointerUp(g, { pointerId: 1, clientY: 170 });
    expect(layerIds()).toEqual(["amb", "b", "a", "sub"]);
    expect(model().layers[2].thickness).toEqual({ value: 100, vary: true, min: 50, max: 150 });
  });

  it("a drag cannot pass the ambient or the substrate, and they cannot be dragged", () => {
    render(<ModelPane />);
    const g = stackLayer("b");
    fireEvent.pointerDown(g, { pointerId: 1, clientY: 100 });
    fireEvent.pointerMove(g, { pointerId: 1, clientY: -900 });
    fireEvent.pointerUp(g, { pointerId: 1, clientY: -900 });
    expect(layerIds()).toEqual(["amb", "b", "a", "sub"]);
    const sub = stackLayer("sub");
    fireEvent.pointerDown(sub, { pointerId: 1, clientY: 100 });
    fireEvent.pointerMove(sub, { pointerId: 1, clientY: -900 });
    fireEvent.pointerUp(sub, { pointerId: 1, clientY: -900 });
    expect(layerIds()).toEqual(["amb", "b", "a", "sub"]);
  });

  it("Alt+Arrow moves a film, plain arrows move between layers, ends stay put", () => {
    render(<ModelPane />);
    stackLayer("a").focus();
    fireEvent.keyDown(stackLayer("a"), { key: "ArrowDown", altKey: true });
    expect(layerIds()).toEqual(["amb", "b", "a", "sub"]);
    expect(document.activeElement).toBe(stackLayer("a"));
    fireEvent.keyDown(stackLayer("a"), { key: "ArrowDown", altKey: true });
    expect(layerIds()).toEqual(["amb", "b", "a", "sub"]);
    fireEvent.keyDown(stackLayer("a"), { key: "ArrowUp", altKey: true });
    expect(layerIds()).toEqual(["amb", "a", "b", "sub"]);
    fireEvent.keyDown(stackLayer("amb"), { key: "ArrowDown", altKey: true });
    expect(layerIds()).toEqual(["amb", "a", "b", "sub"]);
    fireEvent.keyDown(stackLayer("a"), { key: "ArrowDown" });
    expect(useReflWorkspace.getState().selectedLayerId).toBe("b");
    expect(document.activeElement).toBe(stackLayer("b"));
  });

  it("the table's move buttons reorder too", async () => {
    const user = userEvent.setup();
    render(<ModelPane />);
    await user.click(screen.getByRole("button", { name: "Move Film down" }));
    expect(layerIds()).toEqual(["amb", "b", "a", "sub"]);
  });
});

describe("ModelPane constraints", () => {
  const validate = (expr: string) => (expr.includes("bad") ? "Unknown name: bad." : null);

  it("adds a constraint with layer names, stored with wire names", async () => {
    const user = userEvent.setup();
    render(<ModelPane validate={validate} />);
    await user.click(screen.getByRole("button", { name: "Add constraint" }));
    await user.selectOptions(screen.getByLabelText("Target of new constraint"), "L2.thickness");
    const box = screen.getByLabelText("Expression of new constraint");
    await user.type(box, "Film.thickness * 2{Enter}");
    expect(model().constraints).toHaveLength(1);
    expect(model().constraints[0]).toMatchObject({ target: "L2.thickness", expr: "L1.thickness * 2" });
    expect(screen.getByLabelText("Expression of constraint 1")).toHaveValue("Film.thickness * 2");
  });

  it("shows a refusal under the row and does not store it", async () => {
    const user = userEvent.setup();
    render(<ModelPane validate={validate} />);
    await user.click(screen.getByRole("button", { name: "Add constraint" }));
    await user.type(screen.getByLabelText("Expression of new constraint"), "bad + 1{Enter}");
    expect(await screen.findByRole("alert")).toHaveTextContent("Unknown name: bad.");
    expect(model().constraints).toHaveLength(0);
    await user.click(screen.getByRole("button", { name: "Delete new constraint" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("edits and deletes a stored constraint", async () => {
    const user = userEvent.setup();
    useReflWorkspace.getState().setConstraint({ id: "c1", target: "L2.thickness", expr: "L1.thickness" });
    render(<ModelPane validate={validate} />);
    const box = screen.getByLabelText("Expression of constraint 1");
    await user.clear(box);
    await user.type(box, "Film.thickness + 10{Enter}");
    expect(model().constraints[0].expr).toBe("L1.thickness + 10");
    await user.clear(box);
    await user.type(box, "bad{Enter}");
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(model().constraints[0].expr).toBe("L1.thickness + 10");
    await user.click(screen.getByRole("button", { name: "Delete constraint 1" }));
    expect(model().constraints).toHaveLength(0);
  });

  it("re-checks a stored constraint as the model changes", () => {
    useReflWorkspace.getState().setConstraint({ id: "c1", target: "L2.thickness", expr: "gone" });
    render(<ModelPane validate={(e) => (e === "gone" ? "Unknown name: gone." : null)} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Unknown name: gone.");
  });

  it("converts between layer names and positional names", () => {
    const m = makeModel();
    expect(toFriendly("L1.thickness + S2.L2.sld", m)).toBe("Film.thickness + S2.Cap.sld");
    expect(toWire("Film.thickness + S2.Cap.sld", m)).toBe("L1.thickness + S2.L2.sld");
    expect(toWire("scale * 2", m)).toBe("scale * 2");
  });
});
