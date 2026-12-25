// An unavailable command's fix is a row of the palette itself (GUI redesign 6.3): a notice behind the palette's
// dimming layer could be neither clicked nor reached with the keyboard.

import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { NEEDS_DATASET } from "../../lib/menuReasons";
import { useToasts } from "../../store/toasts";
import { useApp } from "../../store/useApp";
import CommandPalette from "./CommandPalette";

const data = { time: [1], values: [[1]], labels: ["a"], units: [""], metadata: {} };
const actions = [
  { id: "curvefit", group: "Analyze", label: "Curve fit…", disabled: true, disabledReason: NEEDS_DATASET, run: vi.fn() },
];

beforeEach(() => {
  localStorage.clear();
  useToasts.setState({ toasts: [] });
  useApp.setState({ datasets: [{ id: "d1", name: "a", data }], activeId: null, cmdkOpen: true });
});
afterEach(() => {
  useApp.setState({ cmdkOpen: false });
  vi.clearAllMocks();
});

describe("command palette fix row", () => {
  it("Enter on the unavailable row moves to the fix; Enter again closes the palette and runs it", () => {
    render(<CommandPalette actions={actions} />);
    const input = screen.getByRole("combobox", { name: "Command" });
    fireEvent.change(input, { target: { value: "curve fit" } });
    expect(screen.getByRole("option", { name: "Curve fit…" })).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(useApp.getState().cmdkOpen).toBe(true);
    expect(screen.getByRole("option", { name: "Select a dataset" })).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(input, { key: "Enter" });
    expect(useApp.getState().cmdkOpen).toBe(false);
    expect(useApp.getState().activeId).toBe("d1");
    expect(useToasts.getState().toasts).toEqual([]);
  });
});
