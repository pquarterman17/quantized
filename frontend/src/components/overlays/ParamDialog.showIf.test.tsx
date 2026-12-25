// A field with `showIf` is shown only while another field holds one of its values; hidden, it keeps what was typed in it
// and still comes back from the dialog, and the first shown field keeps the focus.

import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import ParamDialog from "./ParamDialogBody";
import { askParams, type ParamField } from "./ParamDialog";
import type { ParamValues } from "../../lib/params";

const FIELDS: ParamField[] = [
  { key: "mode", label: "Mode", type: "select", options: ["Plain", "Fancy"], default: "Plain" },
  { key: "depth", label: "Depth", type: "number", default: 3, showIf: { key: "mode", is: ["Fancy"] } },
  { key: "note", label: "Note", type: "text", default: "", showIf: { key: "mode", is: ["Plain", "Fancy"] } },
];

describe("ParamField.showIf", () => {
  it("shows a field for the chosen values only, keeps a hidden field's value, and returns every key", async () => {
    let p!: Promise<ParamValues | null>;
    render(<ParamDialog />);
    act(() => {
      p = askParams("Pick", FIELDS, { confirmLabel: "Go" });
    });
    expect(screen.queryByLabelText("Depth")).toBeNull();
    expect(screen.getByLabelText("Note")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByLabelText("Mode")); // the first SHOWN field has the focus
    fireEvent.change(screen.getByLabelText("Mode"), { target: { value: "Fancy" } });
    fireEvent.change(screen.getByLabelText("Depth"), { target: { value: "7" } });
    fireEvent.change(screen.getByLabelText("Mode"), { target: { value: "Plain" } });
    expect(screen.queryByLabelText("Depth")).toBeNull();
    fireEvent.change(screen.getByLabelText("Mode"), { target: { value: "Fancy" } });
    expect((screen.getByLabelText("Depth") as HTMLInputElement).value).toBe("7"); // typed before it was hidden
    fireEvent.change(screen.getByLabelText("Mode"), { target: { value: "Plain" } });
    fireEvent.click(screen.getByRole("button", { name: "Go" }));
    expect(await p).toEqual({ mode: "Plain", depth: 7, note: "" }); // hidden, and still there
  });
});

describe("ParamField.disabledIf", () => {
  it("greys the field while the named answer holds, and still returns its value", async () => {
    render(<ParamDialog />);
    let p!: Promise<ParamValues | null>;
    act(() => {
      p = askParams("Out", [
        { key: "fmt", label: "Format", type: "select", default: "pdf", options: ["pdf", "png"] },
        { key: "dpi", label: "DPI", type: "number", default: 300, disabledIf: { key: "fmt", is: ["pdf"] } },
      ], { confirmLabel: "Go" });
    });
    expect((screen.getByLabelText("DPI") as HTMLInputElement).disabled).toBe(true);
    fireEvent.change(screen.getByLabelText("Format"), { target: { value: "png" } });
    expect((screen.getByLabelText("DPI") as HTMLInputElement).disabled).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Go" }));
    expect(await p).toEqual({ fmt: "png", dpi: 300 });
  });
});
