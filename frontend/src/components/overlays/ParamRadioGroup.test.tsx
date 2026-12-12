// The "radio" ParamField kind: every option visible with its one-line consequence, a disabled option kept with
// its reason, and the choice reported through onChange.

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { ParamField } from "../../lib/params";
import { ParamFieldRow } from "./ParamFields";

const field: ParamField = {
  key: "action", label: "What to do", type: "radio", default: "Export saved revision",
  options: ["Update report", "Export saved revision"],
  optionHints: { "Update report": "Re-runs the fit on the current data and rewrites the report, then exports", "Export saved revision": "Exports the report as last saved, marked '(saved revision)'" },
};

describe("radio ParamField", () => {
  it("renders each option with its consequence and reports the choice", () => {
    const onChange = vi.fn();
    render(<ParamFieldRow field={field} value="Export saved revision" onChange={onChange} />);
    expect(screen.getByRole("radiogroup", { name: "What to do" })).toBeTruthy();
    expect(screen.getByText(/Re-runs the fit on the current data/)).toBeTruthy();
    expect(screen.getByText(/marked '\(saved revision\)'/)).toBeTruthy();
    expect((screen.getByRole("radio", { name: /Export saved revision/ }) as HTMLInputElement).checked).toBe(true);
    fireEvent.click(screen.getByRole("radio", { name: /Update report/ }));
    expect(onChange).toHaveBeenCalledWith("Update report");
  });

  it("each consequence is the radio's accessible description, even for an option value with spaces", () => {
    render(<ParamFieldRow field={field} value="Export saved revision" onChange={vi.fn()} />);
    expect(screen.getByRole("radio", { name: /Update report/ })).toHaveAccessibleDescription(/Re-runs the fit on the current data/);
    expect(screen.getByRole("radio", { name: /Export saved revision/ })).toHaveAccessibleDescription(/marked '\(saved revision\)'/);
  });

  it("a disabled option stays listed with its reason and cannot be chosen", () => {
    const onChange = vi.fn();
    render(<ParamFieldRow field={{ ...field, disabledOptions: { "Update report": "the worksheet this fit was made on is gone" } }} value="Export saved revision" onChange={onChange} />);
    const update = screen.getByRole("radio", { name: /Update report/ }) as HTMLInputElement;
    expect(update.disabled).toBe(true);
    expect(screen.getByText("Unavailable: the worksheet this fit was made on is gone")).toBeTruthy();
    fireEvent.click(update);
    expect(onChange).not.toHaveBeenCalled();
  });
});
