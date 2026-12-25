// The ModPoly "Fit against X" checkbox: off by default, and only shown for ModPoly.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { useApp } from "../../../store/useApp";
import BaselinePanel from "./BaselinePanel";

afterEach(cleanup);

describe("BaselinePanel Fit against X", () => {
  it("starts off and toggles", () => {
    useApp.setState({ datasets: [], activeId: null, baselineOpen: true });
    render(<BaselinePanel />);
    expect(screen.queryByLabelText(/Fit against X/)).toBeNull();
    fireEvent.change(screen.getByLabelText("Baseline method"), { target: { value: "modpoly" } });
    const box = screen.getByLabelText(/Fit against X/) as HTMLInputElement;
    expect(box.checked).toBe(false);
    fireEvent.click(box);
    expect((screen.getByLabelText(/Fit against X/) as HTMLInputElement).checked).toBe(true);
  });
});
