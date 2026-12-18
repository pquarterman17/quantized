// The "Snap to" dropdown (Aspect ratio / Standard size groups), Lock aspect and
// the ratio text, in the Export-style dialog and in the Canvas panel.

import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { pageSizeFields } from "../../lib/pageSizeFields";
import type { ParamValues } from "../../lib/params";
import type { PageSetup } from "../../lib/pagesetup";
import CanvasPanel from "../workshops/figurebuilder/CanvasPanel";
import ParamDialog from "./ParamDialogBody";
import { askParams } from "./ParamDialog";

const PAGE: PageSetup = { width: 6, height: 4, unit: "in", margins: { left: 0, right: 0, top: 0, bottom: 0 }, aspectDerived: false };

function open(ps: PageSetup | null): Promise<ParamValues | null> {
  let p!: Promise<ParamValues | null>;
  act(() => { p = askParams("Export figure", pageSizeFields(ps), { confirmLabel: "Export" }); });
  return p;
}

describe("Snap to in a size dialog", () => {
  it("is one dropdown with two groups", () => {
    render(<ParamDialog />);
    void open(PAGE);
    const sel = screen.getByLabelText("Snap to");
    expect(sel.tagName).toBe("SELECT");
    const groups = Array.from(sel.querySelectorAll("optgroup")).map((g) => g.label);
    expect(groups).toEqual(["Aspect ratio", "Standard size"]);
    expect(within(sel).getAllByRole("option").length).toBe(1 + 8 + 5);
    expect(screen.getByRole("status", { name: "Current ratio" })).toHaveTextContent("3:2");
  });

  it("a ratio keeps the width, sets the height and the answer carries it", async () => {
    render(<ParamDialog />);
    const p = open(PAGE);
    fireEvent.change(screen.getByLabelText("Snap to"), { target: { value: "ratio:1:1" } });
    expect(screen.getByRole("status", { name: "Current ratio" })).toHaveTextContent("1:1");
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    expect(await p).toMatchObject({ width: 6, height: 6, unit: "in" });
  });

  it("a standard size uses the chosen ratio, in the dialog's unit", async () => {
    render(<ParamDialog />);
    const p = open({ ...PAGE, width: 15.24, height: 10.16, unit: "cm" });
    fireEvent.change(screen.getByLabelText("Snap to"), { target: { value: "ratio:4:3" } });
    fireEvent.change(screen.getByLabelText("Snap to"), { target: { value: "size:double" } });
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    expect(await p).toMatchObject({ width: 18.288, height: 13.716, unit: "cm" });
  });

  it("Lock aspect is off by default; on, editing a side moves the other", async () => {
    render(<ParamDialog />);
    const p = open({ ...PAGE, width: 8, height: 6 });
    const lock = screen.getByLabelText("Lock aspect") as HTMLInputElement;
    expect(lock.checked).toBe(false);
    fireEvent.change(screen.getByLabelText("Width"), { target: { value: "5" } });
    expect(screen.getByLabelText("Height")).toHaveValue("6"); // unlocked: untouched
    expect(screen.getByRole("status", { name: "Current ratio" })).toHaveTextContent("0.83:1");
    fireEvent.change(screen.getByLabelText("Width"), { target: { value: "8" } });
    fireEvent.click(lock);
    fireEvent.change(screen.getByLabelText("Width"), { target: { value: "12" } });
    expect(screen.getByLabelText("Height")).toHaveValue("9");
    fireEvent.change(screen.getByLabelText("Height"), { target: { value: "3" } });
    expect(screen.getByLabelText("Width")).toHaveValue("4");
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    expect(await p).toMatchObject({ width: 4, height: 3 });
  });

  it("blank (preset) size: a ratio starts from the default 6 in width", async () => {
    render(<ParamDialog />);
    const p = open(null);
    expect(screen.getByRole("status", { name: "Current ratio" })).toHaveTextContent("preset size");
    fireEvent.change(screen.getByLabelText("Snap to"), { target: { value: "ratio:16:9" } });
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    expect(await p).toMatchObject({ width: 6, height: 3.375 });
  });
});

describe("Snap to in the Canvas panel", () => {
  it("one pick is one setPageSetup call", () => {
    const set = vi.fn();
    render(<CanvasPanel overrides={{}} patch={vi.fn()} pageSetup={{ ...PAGE, width: 8.5, height: 6 }} setPageSetup={set} />);
    expect(screen.getByRole("status", { name: "Current ratio" })).toHaveTextContent("1.42:1");
    fireEvent.change(screen.getByLabelText("Snap to"), { target: { value: "ratio:4:3" } });
    expect(set).toHaveBeenCalledTimes(1);
    expect(set).toHaveBeenLastCalledWith(expect.objectContaining({ width: 8.5, height: 6.375, unit: "in", aspectDerived: false }));
  });

  it("with the lock on, a typed width sets the height", () => {
    const set = vi.fn();
    render(<CanvasPanel overrides={{}} patch={vi.fn()} pageSetup={{ ...PAGE, width: 8, height: 6 }} setPageSetup={set} />);
    fireEvent.click(screen.getByLabelText("Lock aspect"));
    fireEvent.change(screen.getByLabelText("page width"), { target: { value: "4" } });
    fireEvent.blur(screen.getByLabelText("page width"));
    expect(set).toHaveBeenLastCalledWith(expect.objectContaining({ width: 4, height: 3 }));
  });
});
