import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { useReflWorkspace } from "../../../store/reflWorkspace";
import ModelPane from "./ModelPane";
import { loadModel, makeModel, polarizedData } from "./modelPane.testkit";

const model = () => useReflWorkspace.getState().model!;
const film = () => model().layers.find((l) => l.id === "a")!;

beforeEach(() => loadModel());
afterEach(cleanup);

describe("ModelPane layer table", () => {
  it("toggles a value between fitted and fixed", async () => {
    const user = userEvent.setup();
    render(<ModelPane />);
    expect(film().thickness.vary).toBe(false);
    await user.click(screen.getByRole("button", { name: "Film thickness fixed" }));
    expect(film().thickness.vary).toBe(true);
    await user.click(screen.getByRole("button", { name: "Film thickness fitted" }));
    expect(film().thickness.vary).toBe(false);
  });

  it("commits an edited value and shows SLD in 10^-6 units", async () => {
    const user = userEvent.setup();
    render(<ModelPane />);
    const sld = screen.getByLabelText("Film SLD");
    expect(sld).toHaveValue("4");
    await user.clear(sld);
    await user.type(sld, "2.5{Enter}");
    expect(film().sld.value).toBe(2.5e-6);
    await user.clear(screen.getByLabelText("Film thickness"));
    await user.type(screen.getByLabelText("Film thickness"), "120{Enter}");
    expect(film().thickness.value).toBe(120);
  });

  it("edits the bounds of a fitted value of the selected layer", async () => {
    const user = userEvent.setup();
    render(<ModelPane />);
    await user.click(screen.getByRole("button", { name: "Film thickness fixed" }));
    await user.click(screen.getByLabelText("Film thickness")); // selects the row
    const group = screen.getByRole("group", { name: "Bounds for Film" });
    await user.type(within(group).getByLabelText("Film thickness minimum"), "50{Enter}");
    await user.type(within(group).getByLabelText("Film thickness maximum"), "150{Enter}");
    expect(film().thickness).toMatchObject({ vary: true, min: 50, max: 150 });
    await user.clear(within(group).getByLabelText("Film thickness minimum"));
    await user.keyboard("{Enter}");
    expect(film().thickness.min).toBeNull();
  });

  it("keeps the ambient and the substrate fixed: no thickness, no move or remove", () => {
    render(<ModelPane />);
    expect(screen.getByLabelText("Air thickness not applicable")).toBeInTheDocument();
    expect(screen.getByLabelText("Silicon thickness not applicable")).toBeInTheDocument();
    expect(screen.getByLabelText("Air roughness not applicable")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Remove Air" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Move Silicon up" })).toBeNull();
    expect(screen.getByRole("button", { name: "Move Film up" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Move Cap down" })).toBeDisabled();
  });

  it("shows the magnetic SLD column only for polarized data", () => {
    const { unmount } = render(<ModelPane />);
    expect(screen.queryByLabelText("Film mSLD")).toBeNull();
    unmount();
    loadModel(makeModel({ data: polarizedData }));
    render(<ModelPane />);
    expect(screen.getByLabelText("Film mSLD")).toBeInTheDocument();
  });

  it("renders badges from props, not from the model", () => {
    render(
      <ModelPane
        badges={{ a: [{ kind: "rhat", field: "thickness" }, { kind: "stale" }], b: [{ kind: "derived" }] }}
      />,
    );
    const row = screen.getByLabelText("Name of Film").closest("tr")!;
    expect(within(row).getByText("R-hat poor · thickness")).toBeInTheDocument();
    expect(within(row).getByText("Stale")).toBeInTheDocument();
    expect(within(screen.getByLabelText("Name of Cap").closest("tr")!).getByText("Derived")).toBeInTheDocument();
    expect(screen.queryByText("At a bound")).toBeNull();
  });

  it("adds, renames and removes a layer", async () => {
    const user = userEvent.setup();
    render(<ModelPane />);
    await user.click(screen.getByRole("button", { name: "Add a layer after Film" }));
    expect(model().layers).toHaveLength(5);
    await user.click(screen.getByRole("button", { name: "Remove Cap" }));
    expect(model().layers.map((l) => l.id)).not.toContain("b");
    const name = screen.getByLabelText("Name of Film");
    await user.clear(name);
    await user.type(name, "Permalloy");
    expect(film().name).toBe("Permalloy");
    expect(useReflWorkspace.getState().selectedLayerId).toBe("a");
  });
});

describe("ModelPane samples", () => {
  it("adds a sample column and creates then clears an override", async () => {
    const user = userEvent.setup();
    render(<ModelPane />);
    expect(screen.queryByLabelText("S2 Film thickness")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Add a sample" }));
    const cell = screen.getByLabelText("S2 Film thickness");
    expect(cell).toHaveValue("");
    expect(cell).toHaveAttribute("placeholder", "100");
    await user.type(cell, "130{Enter}");
    expect(film().perSample.S2?.thickness?.value).toBe(130);
    expect(film().thickness.value).toBe(100);
    await user.click(screen.getByRole("button", { name: "S2 Film thickness fixed" }));
    expect(film().perSample.S2?.thickness?.vary).toBe(true);
    await user.clear(screen.getByLabelText("S2 Film thickness"));
    await user.keyboard("{Enter}");
    expect(film().perSample.S2).toBeUndefined();
    expect(screen.getByLabelText("S2 Film thickness")).toHaveValue("");
  });

  it("renames and removes a sample", async () => {
    const user = userEvent.setup();
    render(<ModelPane />);
    await user.click(screen.getByRole("button", { name: "Add a sample" }));
    const name = screen.getByLabelText("Name of S2");
    await user.clear(name);
    await user.type(name, "Annealed");
    expect(model().samples[1].label).toBe("Annealed");
    expect(useReflWorkspace.getState().selectedSample).toBe("S2");
    await user.click(screen.getByRole("button", { name: "Remove S2" }));
    expect(model().samples.map((s) => s.id)).toEqual(["S1"]);
    expect(screen.queryByRole("button", { name: "Remove S1" })).toBeNull();
  });
});

describe("ModelPane graded layers", () => {
  it("turns a film graded, opens the editor, and back to a slab", async () => {
    const user = userEvent.setup();
    render(<ModelPane />);
    await user.click(screen.getByRole("button", { name: "Make graded: Film" }));
    expect(film().graded).toEqual({ knots: [4e-6, 4e-6], method: "pchip" });
    expect(await screen.findByLabelText("Layer 1 SLD knots")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Make this layer a plain slab" }));
    expect(film().graded).toBeUndefined();
  });
});
