// Error-role override (MAIN_PLAN #36). The behaviours worth pinning: detection
// happens when ASKED (never silently), a one-sided binding is called out rather
// than silently drawing nothing, and removing a binding leaves the column alone.

import { fireEvent, render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import ErrorRolesCard from "./ErrorRolesCard";
import { useApp } from "../../store/useApp";
import { useGlobalShortcuts } from "../../useGlobalShortcuts";
import type { Dataset } from "../../lib/types";
import { buildErrorSpans } from "../../lib/errorbars";

const ds = (labels: string[], errorRoles?: Dataset["errorRoles"]): Dataset => ({
  id: "d1",
  name: "r.dat",
  data: {
    time: [0, 1],
    values: [labels.map(() => 1), labels.map(() => 2)],
    labels,
    units: labels.map(() => ""),
    metadata: {},
  },
  ...(errorRoles ? { errorRoles } : {}),
});

beforeEach(() => useApp.setState({ datasets: [], activeId: "d1", status: "" }));

describe("ErrorRolesCard — manual Add on the Stage (figures-audit #10/#14)", () => {
  it("Add binds the next free column as a symmetric error of the first plotted series", () => {
    const d = ds(["Signal", "Noise", "Other"]);
    useApp.setState({ datasets: [d], yKeys: null, xKey: null });
    render(<ErrorRolesCard active={d} />);
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(useApp.getState().datasets[0].errorRoles).toEqual([{ channel: 1, target: 0, axis: "y", side: "both" }]);
  });

  it("Add ± pair binds two columns as the + and − halves (asymmetric)", () => {
    const d = ds(["Signal", "Up", "Down"]);
    useApp.setState({ datasets: [d], yKeys: null, xKey: null });
    render(<ErrorRolesCard active={d} />);
    fireEvent.click(screen.getByRole("button", { name: "Add ± pair" }));
    expect(useApp.getState().datasets[0].errorRoles).toEqual([
      { channel: 1, target: 0, axis: "y", side: "+" },
      { channel: 2, target: 0, axis: "y", side: "-" },
    ]);
  });

  it("Add X error binds a horizontal error; with a Y error the series has both spans (the Box needs them)", () => {
    const d = ds(["Signal", "dSignal", "dX"]);
    useApp.setState({ datasets: [d], yKeys: null, xKey: null });
    const view = render(<ErrorRolesCard active={d} />);
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    view.rerender(<ErrorRolesCard active={useApp.getState().datasets[0]} />);
    fireEvent.click(screen.getByRole("button", { name: "Add X error" }));
    const roles = useApp.getState().datasets[0].errorRoles ?? [];
    expect(roles).toEqual([
      { channel: 1, target: 0, axis: "y", side: "both" },
      { channel: 2, target: 0, axis: "x", side: "both" },
    ]);
    const spans = buildErrorSpans(useApp.getState().datasets[0].data, [0], roles).get(1) ?? [];
    expect(spans.map((s) => s.axis).sort()).toEqual(["x", "y"]);
  });

  it("says so when no column is left to add", () => {
    const d = ds(["Signal", "dSignal"], [{ channel: 1, target: 0, axis: "y", side: "both" }]);
    useApp.setState({ datasets: [d], yKeys: null, xKey: null });
    render(<ErrorRolesCard active={d} />);
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(useApp.getState().status).toMatch(/already bound/);
  });

  it("names every row control, and gives the column name its own line", () => {
    const d = ds(["Signal", "dSignal"], [{ channel: 1, target: 0, axis: "y", side: "both" }]);
    useApp.setState({ datasets: [d] });
    render(<ErrorRolesCard active={d} />);
    const column = screen.getByRole("combobox", { name: "Error column 1" });
    const side = screen.getByRole("combobox", { name: "Error column 1 side" });
    expect(screen.getByRole("combobox", { name: "Error column 1 describes" })).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Error column 1 direction" })).toBeInTheDocument();
    // Before the fix the name and all three selects shared one 296px line
    // and "± symmetric" clipped; the side select now lives on its own line.
    expect(column.parentElement).not.toBe(side.parentElement);
    expect(side.style.maxWidth).toBe("");
  });
});

describe("ErrorRolesCard", () => {
  it("offers a COMPUTED error for a single-channel dataset (gap audit 2 #14)", () => {
    const d = ds(["M"]);
    render(<ErrorRolesCard active={d} />);
    expect(screen.getByRole("combobox", { name: "Computed error source" })).toBeInTheDocument();
  });

  it("explains itself when nothing is bound", () => {
    render(<ErrorRolesCard active={ds(["M", "dM"])} />);
    expect(screen.getByText(/No error columns bound/)).toBeInTheDocument();
  });

  it("detects bindings only when ASKED", () => {
    const d = ds(["R", "dR"]);
    useApp.setState({ datasets: [d] });
    render(<ErrorRolesCard active={d} />);
    expect(useApp.getState().datasets[0].errorRoles).toBeUndefined();
    fireEvent.click(screen.getByRole("button", { name: /Detect from names/ }));
    expect(useApp.getState().datasets[0].errorRoles).toEqual([
      { channel: 1, target: 0, axis: "y", side: "both" },
    ]);
  });

  it("says so when nothing is recognizable, instead of failing silently", () => {
    const d = ds(["Temp", "Moment"]);
    useApp.setState({ datasets: [d] });
    render(<ErrorRolesCard active={d} />);
    fireEvent.click(screen.getByRole("button", { name: /Detect from names/ }));
    expect(useApp.getState().status).toContain("no error columns recognized");
  });

  it("WARNS about a one-sided binding rather than drawing nothing quietly", () => {
    const roles: Dataset["errorRoles"] = [{ channel: 1, target: 0, axis: "y", side: "+" }];
    const d = ds(["M", "up"], roles);
    useApp.setState({ datasets: [d] });
    render(<ErrorRolesCard active={d} />);
    expect(screen.getByRole("alert")).toHaveTextContent("needs BOTH halves");
  });

  it("does not warn once both halves are present", () => {
    const roles: Dataset["errorRoles"] = [
      { channel: 1, target: 0, axis: "y", side: "+" },
      { channel: 2, target: 0, axis: "y", side: "-" },
    ];
    const d = ds(["M", "up", "dn"], roles);
    useApp.setState({ datasets: [d] });
    render(<ErrorRolesCard active={d} />);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("removes a binding without touching the column's data", () => {
    const roles: Dataset["errorRoles"] = [{ channel: 1, target: 0, axis: "y", side: "both" }];
    const d = ds(["M", "dM"], roles);
    useApp.setState({ datasets: [d] });
    render(<ErrorRolesCard active={d} />);
    fireEvent.click(screen.getByRole("button", { name: /Remove error role/ }));
    const after = useApp.getState().datasets[0];
    // Round 7 (BLOCKER 2): removing the LAST binding is a deliberate
    // setErrorRoles(id, []) — the O1 "checked: none" marker, not "never
    // determined" — so it must persist as `[]`, not collapse to
    // `undefined` and re-invite a `?? inferErrorBindings(...)` re-guess.
    expect(after.errorRoles).toEqual([]);
    expect(after.data.values).toEqual(d.data.values); // a reference, not a rewrite
  });

  describe("an Inspector decision is recorded as a confirmed pairing (lib/errorRoleConfirm.ts)", () => {
    const low: NonNullable<Dataset["errorRoles"]> = [{ channel: 1, target: 0, axis: "y", side: "both" }];
    const live = () => useApp.getState().datasets[0];

    it("offers Confirm on an adjacency-only pairing and records it once clicked", () => {
      useApp.setState({ datasets: [ds(["R", "err"], low)] });
      const { rerender } = render(<ErrorRolesCard active={live()} />);
      fireEvent.click(screen.getByRole("button", { name: "Confirm error role for err" }));
      expect(live().data.metadata.error_roles).toEqual(low);
      rerender(<ErrorRolesCard active={live()} />);
      expect(screen.queryByRole("button", { name: /Confirm error role/ })).toBeNull();
    });

    it("an edit records the edited pairing; a removal withdraws it", () => {
      useApp.setState({ datasets: [ds(["R", "err", "S"], low)] });
      const { rerender } = render(<ErrorRolesCard active={live()} />);
      fireEvent.change(screen.getByTitle(/series \(or axis\)/), { target: { value: "2" } });
      expect(live().data.metadata.error_roles).toEqual([{ channel: 1, target: 2, axis: "y", side: "both" }]);
      rerender(<ErrorRolesCard active={live()} />);
      fireEvent.click(screen.getByRole("button", { name: /Remove error role/ }));
      expect(live().data.metadata.error_roles).toEqual([]);
    });

    it("re-pointing a row to another column keeps focus on its select and withdraws the old column's decision", () => {
      useApp.setState({ datasets: [ds(["R", "err", "S"], low)] });
      const { rerender } = render(<ErrorRolesCard active={live()} />);
      fireEvent.change(screen.getByTitle(/series \(or axis\)/), { target: { value: "0" } }); // confirms column 1
      rerender(<ErrorRolesCard active={live()} />);
      const column = screen.getByRole("combobox", { name: "Error column 1" });
      column.focus();
      fireEvent.change(column, { target: { value: "2" } });
      rerender(<ErrorRolesCard active={live()} />);
      expect(live().errorRoles).toEqual([{ channel: 2, target: 0, axis: "y", side: "both" }]);
      expect(live().data.metadata.error_roles).toEqual([{ channel: 2, target: 0, axis: "y", side: "both" }]);
      expect(document.activeElement).toBe(screen.getByRole("combobox", { name: "Error column 1" }));
      expect(document.activeElement).not.toBe(document.body);
    });

    it("a name-backed pairing needs no confirmation", () => {
      useApp.setState({ datasets: [ds(["R", "dR"], low)] });
      render(<ErrorRolesCard active={live()} />);
      expect(screen.queryByRole("button", { name: /Confirm error role/ })).toBeNull();
    });
  });

  it("re-points a binding to a different axis", () => {
    const roles: Dataset["errorRoles"] = [{ channel: 1, target: 0, axis: "y", side: "both" }];
    const d = ds(["M", "dM"], roles);
    useApp.setState({ datasets: [d] });
    render(<ErrorRolesCard active={d} />);
    const axis = screen.getByTitle(/horizontally/) as HTMLSelectElement;
    fireEvent.change(axis, { target: { value: "x" } });
    expect(useApp.getState().datasets[0].errorRoles?.[0].axis).toBe("x");
  });

  // The row's ✕ and ✓ were <span role="button">: ✕ had tabIndex={-1} and no
  // key handler, so a keyboard user could not remove a binding at all.
  describe("keyboard access to the row controls", () => {
    const live = () => useApp.getState().datasets[0];
    const tabTo = async (user: ReturnType<typeof userEvent.setup>, target: HTMLElement) => {
      for (let k = 0; k < 30 && document.activeElement !== target; k++) await user.tab();
    };

    it("Tab reaches the remove control, Enter removes the binding, and focus stays off <body>", async () => {
      const user = userEvent.setup();
      useApp.setState({ datasets: [ds(["M", "dM"], [{ channel: 1, target: 0, axis: "y", side: "both" }])] });
      const { rerender } = render(<ErrorRolesCard active={live()} />);
      const remove = screen.getByRole("button", { name: /Remove error role/ });
      await tabTo(user, remove);
      expect(remove).toHaveFocus();
      await user.keyboard("{Enter}");
      expect(live().errorRoles).toEqual([]);
      rerender(<ErrorRolesCard active={live()} />);
      expect(screen.queryByRole("button", { name: /Remove error role/ })).toBeNull();
      expect(document.activeElement).not.toBe(document.body);
    });

    it("absorbs Delete on a focused remove control instead of letting it remove the dataset", async () => {
      // Now that ✕ takes focus, an unabsorbed Delete would reach the global
      // Delete shortcut and remove the active DATASET, not this one binding.
      // The real global listener is mounted, so this checks that outcome.
      useApp.setState({
        datasets: [ds(["M", "dM"], [{ channel: 1, target: 0, axis: "y", side: "both" }])],
        confirmRemove: false,
      });
      renderHook(() => useGlobalShortcuts());
      render(<ErrorRolesCard active={live()} />);
      const remove = screen.getByRole("button", { name: /Remove error role/ });
      remove.focus();
      expect(fireEvent.keyDown(remove, { key: "Delete" })).toBe(false); // defaultPrevented
      expect(fireEvent.keyDown(remove, { key: "Backspace" })).toBe(false);
      expect(useApp.getState().datasets).toHaveLength(1);
      expect(live().errorRoles).toHaveLength(1);
      // Control: the same key from a Library row does remove it, so the listener is live.
      // The key loads its resolver on demand (lib/deleteSelection), so the removal lands a tick later.
      document.body.insertAdjacentHTML("beforeend", '<div class="qzk-library" tabindex="-1"></div>');
      const library = document.body.lastElementChild as HTMLElement;
      library.focus();
      fireEvent.keyDown(library, { key: "Delete" });
      await vi.waitFor(() => expect(useApp.getState().datasets).toHaveLength(0));
      library.remove();
    });

    it("names a binding whose column is gone the way the row shows it", () => {
      useApp.setState({ datasets: [ds(["M", "dM"], [{ channel: 5, target: 0, axis: "y", side: "both" }])] });
      render(<ErrorRolesCard active={live()} />);
      expect(screen.getByRole("button", { name: "Remove error role for ch 5" })).toBeInTheDocument();
    });

    it("confirming from the keyboard does not drop focus to <body> when ✓ disappears", async () => {
      // ✓ removes itself once the pairing is confirmed. Focus left on <body>
      // arms the global Delete shortcut, which removes the active dataset.
      const user = userEvent.setup();
      useApp.setState({ datasets: [ds(["R", "err"], [{ channel: 1, target: 0, axis: "y", side: "both" }])] });
      const { rerender } = render(<ErrorRolesCard active={live()} />);
      const confirm = screen.getByRole("button", { name: "Confirm error role for err" });
      await tabTo(user, confirm);
      expect(confirm).toHaveFocus();
      await user.keyboard(" ");
      rerender(<ErrorRolesCard active={live()} />);
      expect(screen.queryByRole("button", { name: /Confirm error role/ })).toBeNull();
      expect(document.activeElement).not.toBe(document.body);
    });
  });
});
