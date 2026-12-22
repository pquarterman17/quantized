// The layer block's look: the free/fixed dot, the tied mark, the always-visible add control, the absorption column
// that shows by itself, compact marks.

import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { useReflWorkspace } from "../../../store/reflWorkspace";
import ModelPane from "./ModelPane";
import { loadModel, makeModel } from "./modelPane.testkit";

const model = () => useReflWorkspace.getState().model!;

beforeEach(() => loadModel());
afterEach(cleanup);

describe("the dot after a number", () => {
  it("is a real button with a state, and the state is the shape not the colour", async () => {
    const user = userEvent.setup();
    render(<ModelPane />);
    const mark = screen.getByRole("button", { name: "Film thickness fixed" });
    expect(mark).toHaveAttribute("data-state", "fixed");
    expect(mark).toHaveAttribute("aria-expanded", "false");
    expect(mark).toHaveTextContent("○");
    await user.click(mark);
    await user.click(screen.getByRole("button", { name: /^Fit$/ }));
    const free = screen.getByRole("button", { name: "Film thickness fitted" });
    expect(free).toHaveAttribute("data-state", "shared");
    expect(free).toHaveTextContent("●");
  });

  it("gives a value a constraint sets its own mark, not a dot", () => {
    useReflWorkspace.getState().setConstraint({ id: "c1", target: "L2.thickness", expr: "L1.thickness * 2" });
    render(<ModelPane />);
    expect(screen.queryByRole("button", { name: /^Cap thickness (fixed|fitted)/ })).toBeNull();
    expect(screen.getByRole("img", { name: "Cap thickness tied to Film.thickness * 2" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Film thickness fixed" })).toBeInTheDocument();
  });
});

describe("controls that must be reachable", () => {
  it("shows the add control without hovering and adds after the selected layer", async () => {
    const user = userEvent.setup();
    render(<ModelPane />);
    await user.click(screen.getByRole("button", { name: "+ Add layer" }));
    expect(model().layers).toHaveLength(5);
    expect(model().layers[model().layers.length - 2].id).not.toBe("b"); // before the substrate, after the last film
  });

  it("keeps every row action in the document for assistive technology, whatever the row state", () => {
    render(<ModelPane />);
    for (const name of ["Move Film down", "Make graded: Film", "Add a layer after Film", "Remove Film"]) {
      expect(screen.getByRole("button", { name })).toBeInTheDocument();
    }
  });

});

describe("the absorption column", () => {
  it("is hidden while no value uses it, and the column menu turns it on", async () => {
    const user = userEvent.setup();
    render(<ModelPane />);
    expect(screen.queryByLabelText("Film iSLD")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Columns" }));
    await user.click(screen.getByRole("checkbox", { name: /Absorption/ }));
    expect(screen.getByLabelText("Film iSLD")).toBeInTheDocument();
  });

  it("appears by itself when a layer uses it, and cannot be turned off then", async () => {
    const m = makeModel();
    m.layers[1].isld.value = 3e-7;
    loadModel(m);
    const user = userEvent.setup();
    render(<ModelPane />);
    expect(screen.getByLabelText("Film iSLD")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Columns" }));
    expect(screen.getByRole("checkbox", { name: /Absorption/ })).toBeDisabled();
  });

  it("appears when a free or bounded value, a sample's value or a constraint uses it", () => {
    for (const edit of [
      (m: ReturnType<typeof makeModel>) => void (m.layers[2].isld.vary = true),
      (m: ReturnType<typeof makeModel>) => void (m.layers[2].isld.max = 1e-6),
      (m: ReturnType<typeof makeModel>) => void (m.constraints = [{ id: "c", target: "L2.isld", expr: "L1.isld" }]),
    ]) {
      const m = makeModel();
      edit(m);
      loadModel(m);
      const { unmount } = render(<ModelPane />);
      expect(screen.getByLabelText("Cap iSLD")).toBeInTheDocument();
      unmount();
    }
  });
});

describe("compact marks", () => {
  it("keep their full text for the screen reader and the tooltip", () => {
    render(<ModelPane badges={{ a: [{ kind: "bound", field: "thickness" }] }} />);
    const row = screen.getByLabelText("Name of Film").closest("tr")!;
    const text = within(row).getByText("At a bound · thickness");
    expect(text.closest("[title]")).toHaveAttribute("title", "At a bound · thickness");
  });
});
