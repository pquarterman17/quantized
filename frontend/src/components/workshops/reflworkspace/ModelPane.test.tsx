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
  it("fits and fixes a value through its menu", async () => {
    const user = userEvent.setup();
    render(<ModelPane />);
    expect(film().thickness.vary).toBe(false);
    await user.click(screen.getByRole("button", { name: "Film thickness fixed" }));
    await user.click(screen.getByRole("button", { name: /^Fit$/ }));
    expect(film().thickness.vary).toBe(true);
    expect(screen.getByRole("button", { name: "Film thickness fitted" })).toHaveAttribute("aria-expanded", "true");
    await user.click(screen.getByRole("button", { name: /^Fixed$/ }));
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

  it("edits the limits of a value in its menu, and clearing one restores the default", async () => {
    const user = userEvent.setup();
    render(<ModelPane />);
    await user.click(screen.getByRole("button", { name: "Film thickness fixed" }));
    await user.click(screen.getByRole("button", { name: /^Fit$/ }));
    await user.type(screen.getByLabelText("Film thickness minimum"), "50{Enter}");
    await user.type(screen.getByLabelText("Film thickness maximum"), "150{Enter}");
    expect(film().thickness).toMatchObject({ vary: true, min: 50, max: 150 });
    await user.clear(screen.getByLabelText("Film thickness minimum"));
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

/** Two data sets of one film: the second is bound to S2. */
function twoSets(): void {
  const m = makeModel({ data: [...polarizedData, { ...polarizedData[0], sample: "S2" }] });
  loadModel({ ...m, samples: [{ id: "S1", label: "1 T" }, { id: "S2", label: "40 mT" }] });
}

describe("ModelPane data sets", () => {
  it("shows one column and a button per data set; typing into a shared value changes it for all", async () => {
    twoSets();
    const user = userEvent.setup();
    render(<ModelPane />);
    expect(screen.getByRole("group", { name: "Show values for" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "40 mT" }));
    expect(useReflWorkspace.getState().selectedSample).toBe("S2");
    const cell = screen.getByLabelText("Film thickness");
    expect(cell).toHaveValue("100");
    await user.clear(cell);
    await user.type(cell, "130{Enter}");
    expect(film().thickness.value).toBe(130);
    expect(film().perSample.S2).toBeUndefined();
  });

  it("separate values: each data set keeps its own, and going back finds them", async () => {
    twoSets();
    const user = userEvent.setup();
    render(<ModelPane />);
    await user.click(screen.getByRole("button", { name: "Film thickness fixed" }));
    await user.click(screen.getByRole("button", { name: /Fit, separate for each data set/ }));
    await user.click(screen.getByRole("button", { name: "40 mT" }));
    const cell = screen.getByLabelText("Film thickness");
    await user.clear(cell);
    await user.type(cell, "130{Enter}");
    expect(film().perSample.S2?.thickness?.value).toBe(130);
    expect(film().thickness.value).toBe(100);
    await user.click(screen.getByRole("button", { name: /Fit, one value for all data/ }));
    expect(film().perSample.S2).toBeUndefined();
    await user.click(screen.getByRole("button", { name: /Fit, separate for each data set/ }));
    expect(film().perSample.S2?.thickness?.value).toBe(130);
  });

  it("says so and changes nothing when a constraint the user wrote sets the value", async () => {
    twoSets();
    useReflWorkspace.getState().setConstraint({ id: "c1", target: "S2.L1.msld", expr: "L1.msld" });
    const user = userEvent.setup();
    render(<ModelPane />);
    await user.click(screen.getByRole("button", { name: "Film mSLD fixed" }));
    await user.click(screen.getByRole("button", { name: /Fit, separate for each data set/ }));
    expect(screen.getByRole("alert")).toHaveTextContent(/constraint you wrote/);
    expect(film().perSample.S2).toBeUndefined();
    expect(film().msld.vary).toBe(false);
  });

  it("types the magnetic SLD in kA/m and reads the same number back", async () => {
    twoSets();
    const { useReflWsView } = await import("../../../store/reflWsView");
    const { perAngstromSq } = await import("../../../lib/reflMagUnit");
    useReflWsView.getState().setMagUnit("kam");
    const user = userEvent.setup();
    render(<ModelPane />);
    const cell = screen.getByLabelText("Film mSLD");
    await user.clear(cell);
    await user.type(cell, "800{Enter}");
    expect(film().msld.value).toBeCloseTo(800 / perAngstromSq("kam"), 14);
    expect(screen.getByLabelText("Film mSLD")).toHaveValue("800");
    useReflWsView.getState().setMagUnit("sld");
  });

  it("lists only the data sets that have cross sections", () => {
    twoSets();
    useReflWorkspace.getState().addSample(); // a third sample, with no cross section
    render(<ModelPane />);
    const group = screen.getByRole("group", { name: "Show values for" });
    expect(within(group).getAllByRole("button")).toHaveLength(2);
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

describe("ModelPane groups", () => {
  it("a member of a group shows the menu mark, not the tie of a constraint", async () => {
    const m = makeModel({ data: ["S1", "S2", "S3"].map((sample) => ({ ...polarizedData[0], sample: sample as "S1" })) });
    loadModel({ ...m, samples: [{ id: "S1", label: "1 T" }, { id: "S2", label: "300 mT" }, { id: "S3", label: "40 mT" }] });
    const user = userEvent.setup();
    render(<ModelPane />);
    await user.click(screen.getByRole("button", { name: "Film mSLD fixed" }));
    await user.click(screen.getByRole("button", { name: /Fit, in groups/ }));
    await user.selectOptions(screen.getByLabelText("Group of 300 mT"), "A");
    expect(model().constraints.some((c) => c.id.startsWith("grp-tie-"))).toBe(true);
    await user.click(screen.getByRole("button", { name: "300 mT" }));
    expect(screen.getByRole("button", { name: /^Film mSLD fitted/ })).toBeInTheDocument();
    expect(screen.queryByRole("img", { name: /Film mSLD tied/ })).toBeNull();
  });
});
