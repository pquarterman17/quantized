// Changing the Unit in a page dialog converts the typed lengths (the same page); it does not relabel them.

import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { unitChangePatch } from "../../lib/pageSnap";
import { pageSizeFields } from "../../lib/pageSizeFields";
import type { ParamField, ParamValues } from "../../lib/params";
import type { PageSetup, PageUnit } from "../../lib/pagesetup";
import ParamDialog from "./ParamDialogBody";
import { askParams } from "./ParamDialog";

const PAGE: PageSetup = { width: 6, height: 4, unit: "in", margins: { left: 0.25, right: 0.25, top: 0, bottom: 0 }, aspectDerived: false };
const MARGINS: ParamField[] = [
  { key: "mleft", label: "Margin left", type: "number", default: 0.25 },
  { key: "mtop", label: "Margin top", type: "number", default: 0 },
];

describe("page dialog unit change", () => {
  it("converts width, height and margins instead of relabelling them", async () => {
    render(<ParamDialog />);
    let p!: Promise<ParamValues | null>;
    act(() => { p = askParams("Page setup", [...pageSizeFields(PAGE), ...MARGINS], { confirmLabel: "Apply" }); });
    fireEvent.change(screen.getByLabelText("Unit"), { target: { value: "cm" } });
    expect(screen.getByLabelText("Width")).toHaveValue("15.24");
    expect(screen.getByLabelText("Height")).toHaveValue("10.16");
    expect(screen.getByLabelText("Margin left")).toHaveValue("0.635");
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(await p).toMatchObject({ width: 15.24, height: 10.16, unit: "cm", mleft: 0.635, mtop: 0 });
  });

  it("keeps a blank dimension blank", () => {
    expect(unitChangePatch({ width: "", height: 4, unit: "in" }, "in", "mm")).toEqual({ height: 101.6 });
  });

  it("round trips in -> cm -> mm -> px -> in within rounding", () => {
    let v: ParamValues = { width: 6, height: 4 };
    let unit: PageUnit = "in";
    for (const next of ["cm", "mm", "px", "in"] as PageUnit[]) {
      v = { ...v, ...unitChangePatch(v, unit, next) };
      unit = next;
    }
    expect(Number(v.width)).toBeCloseTo(6, 2);
    expect(Number(v.height)).toBeCloseTo(4, 2);
    const px = unitChangePatch({ width: 6 }, "in", "px");
    expect(px.width).toBe(576);
  });
});
