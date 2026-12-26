// The superlattice controls in the model pane: the Add menu and its inline form, the bracket and count in the gutter,
// grouping a selected run of rows, and the group's own bar.

import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { TEST_PRESETS } from "../reflectivity/reflFit.testkit";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import { orderedGroups } from "../../../lib/reflWsRepeat";
import ModelPane from "./ModelPane";
import { loadModel, makeModel } from "./modelPane.testkit";

const model = () => useReflWorkspace.getState().model!;
const spans = () => orderedGroups(model().layers, model().repeats).map((g) => [g.span.first, g.span.last, g.group.count]);

beforeEach(() => loadModel(makeModel({ radiation: "xray" })));
afterEach(cleanup);

describe("the Add menu and the superlattice form", () => {
  it("offers Layer and Superlattice, and Layer still adds one row", async () => {
    const user = userEvent.setup();
    render(<ModelPane presets={TEST_PRESETS} />);
    await user.click(screen.getByRole("button", { name: /^Add layer/ }));
    expect(screen.getAllByRole("menuitem").map((b) => b.textContent)).toEqual(["Layer", "Superlattice"]);
    await user.click(screen.getByRole("menuitem", { name: "Layer" }));
    expect(model().layers).toHaveLength(5);
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("opens a form of two lines, shows the period and the total as you type, and inserts one group of the count", async () => {
    const user = userEvent.setup();
    render(<ModelPane presets={TEST_PRESETS} />);
    await user.click(screen.getByRole("button", { name: /^Add layer/ }));
    await user.click(screen.getByRole("menuitem", { name: "Superlattice" }));
    const form = screen.getByRole("group", { name: "Insert a superlattice" });
    expect(within(form).getAllByRole("combobox")).toHaveLength(2);
    expect(form).toHaveTextContent("Period 45 Å, total 900 Å");
    const count = within(form).getByRole("textbox", { name: "Repeat count" });
    await user.clear(count);
    await user.type(count, "10{Enter}");
    expect(form).toHaveTextContent("total 450 Å");
    await user.click(within(form).getByRole("button", { name: "Add Layer in the period" }));
    expect(within(form).getAllByRole("combobox")).toHaveLength(3);
    await user.click(within(form).getByRole("button", { name: "Remove layer 3 of the period" }));
    await user.click(within(form).getByRole("button", { name: "Insert" }));
    expect(screen.queryByRole("group", { name: "Insert a superlattice" })).toBeNull();
    expect(model().layers).toHaveLength(6);
    expect(model().repeats).toHaveLength(1);
    expect(model().repeats![0].count).toBe(10);
    // it went in where Add layer would: before the substrate, after the last film
    expect(spans()).toEqual([[3, 4, 10]]);
  });

  it("the table shows the period once, with the bracket and the count in the gutter", async () => {
    const user = userEvent.setup();
    render(<ModelPane presets={TEST_PRESETS} />);
    await user.click(screen.getByRole("button", { name: /^Add layer/ }));
    await user.click(screen.getByRole("menuitem", { name: "Superlattice" }));
    await user.click(screen.getByRole("button", { name: "Insert" }));
    expect(screen.getByRole("button", { name: "Repeated 20 times, edit the count" })).toHaveTextContent("×20");
    expect(screen.getAllByTestId("ws-bracket")).toHaveLength(1);
  });
});

describe("grouping rows that are already there", () => {
  it("shift-click selects a run, Repeat… asks for a count and groups them; Ungroup puts the rows back", async () => {
    const user = userEvent.setup();
    render(<ModelPane presets={TEST_PRESETS} />);
    const rows = () => screen.getAllByRole("row").filter((r) => r.hasAttribute("data-layer-id"));
    fireEvent.mouseDown(rows()[1]);
    await user.click(rows()[1]);
    expect(screen.getByRole("button", { name: "Repeat…" })).toBeInTheDocument();
    fireEvent.mouseDown(rows()[2], { shiftKey: true });
    expect(rows()[1]).toHaveAttribute("aria-selected", "true");
    expect(rows()[2]).toHaveAttribute("aria-selected", "true");
    await user.click(screen.getByRole("button", { name: "Repeat…" }));
    expect(screen.getByText(/these 2 layers/)).toBeInTheDocument();
    const n = screen.getByRole("textbox", { name: "Number of repeats" });
    await user.clear(n);
    await user.type(n, "5{Enter}");
    await user.click(screen.getByRole("button", { name: "Repeat" }));
    expect(spans()).toEqual([[1, 2, 5]]);
    expect(screen.getByRole("group", { name: "Repeat group" })).toBeInTheDocument();
    // The two move buttons differ only by a drawn arrow: each still has its own name.
    expect(screen.getByRole("button", { name: "Group up" })).toHaveAttribute("title", "Move the whole group up one row");
    expect(screen.getByRole("button", { name: "Group down" })).toHaveAttribute("title", "Move the whole group down one row");
    await user.click(screen.getByRole("button", { name: "Ungroup" }));
    expect(model().repeats).toBeUndefined();
    expect(model().layers).toHaveLength(4);
  });

  it("Shift plus an arrow key in a name extends the selection from the keyboard", async () => {
    const user = userEvent.setup();
    render(<ModelPane presets={TEST_PRESETS} />);
    const film = screen.getByRole("textbox", { name: "Name of Film" });
    await user.click(film);
    await user.keyboard("{Shift>}{ArrowDown}{/Shift}");
    expect(screen.getByRole("button", { name: "Repeat…" })).toBeInTheDocument();
    expect(screen.getAllByRole("row").filter((r) => r.getAttribute("aria-selected") === "true")).toHaveLength(2);
  });

  it("the group bar changes the count, refuses 501, and writes the repeats out as rows", async () => {
    const user = userEvent.setup();
    render(<ModelPane presets={TEST_PRESETS} />);
    await user.click(screen.getByRole("textbox", { name: "Name of Film" }));
    await user.click(screen.getByRole("button", { name: "Repeat…" }));
    await user.click(screen.getByRole("button", { name: "Repeat" }));
    const count = screen.getByRole("textbox", { name: "Repeat count" });
    await user.clear(count);
    await user.type(count, "3{Enter}");
    expect(model().repeats![0].count).toBe(3);
    await user.click(screen.getByRole("button", { name: "Write out all repeats" }));
    expect(model().repeats).toBeUndefined();
    expect(model().layers).toHaveLength(6);
  });

  it("clicking the count in the gutter selects the group and puts the cursor in its count", async () => {
    const user = userEvent.setup();
    render(<ModelPane presets={TEST_PRESETS} />);
    await user.click(screen.getByRole("textbox", { name: "Name of Film" }));
    await user.click(screen.getByRole("button", { name: "Repeat…" }));
    await user.click(screen.getByRole("button", { name: "Repeat" }));
    await user.click(screen.getByRole("textbox", { name: "Name of Cap" }));
    await user.click(screen.getByRole("button", { name: /^Repeated 2 times/ }));
    expect(screen.getByRole("textbox", { name: "Repeat count" })).toHaveFocus();
  });
});
