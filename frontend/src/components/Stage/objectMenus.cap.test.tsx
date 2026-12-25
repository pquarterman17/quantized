// GUI_REDESIGN_PLAN 3.3: the shape and text menus list only that object's
// commands, within 14 rows.

import { beforeEach, describe, expect, it } from "vitest";

import { useApp } from "../../store/useApp";
import { names, rows, sub } from "../../test/plotMenuCtx";
import { annotationMenuItems, shapeMenuItems } from "./objectMenus";

const conv = { toPage: { x: 0, y: 0 }, toData: { x: 0, y: 0 } };
const shapeConv = { toPage: { x1: 0, y1: 0, x2: 1, y2: 1 }, toData: { x1: 0, y1: 0, x2: 1, y2: 1 } };

beforeEach(() => {
  useApp.setState({ annotations: [], shapes: [], history: [] });
});

describe("text menu", () => {
  it("lists the note's commands and duplicates it as one undo step", () => {
    const id = useApp.getState().addAnnotation(1, 2, "Tc onset");
    const items = annotationMenuItems(id, conv);
    expect(names(items)).toEqual([
      "#Tc onset", "Edit text…", "Show anchor dot", "Pin to page", "Frame", "Size +", "Size −", "Duplicate", "—", "Format text…", "Delete",
    ]);
    expect(rows(items)).toBeLessThanOrEqual(14);
    useApp.setState({ history: [] });
    const dup = items.find((i) => "label" in i && i.label === "Duplicate");
    if (dup && "run" in dup) dup.run();
    expect(useApp.getState().annotations.map((a) => a.text)).toEqual(["Tc onset", "Tc onset"]);
    expect(useApp.getState().history).toHaveLength(1);
  });
});

describe("shape menu", () => {
  it("lists stroke, width, opacity, the checks, Format shape… and Delete", () => {
    useApp.getState().addShape({ kind: "rect", x1: 0, y1: 0, x2: 1, y2: 1 });
    const items = shapeMenuItems(useApp.getState().shapes[0]!.id, shapeConv)!;
    expect(names(items)).toEqual(["#Rectangle", "#Stroke", "@swatches", "#Fill", "@swatches", "Width", "Opacity", "Dashed", "Pin to page", "—", "Format shape…", "Delete"]);
    expect(rows(items)).toBeLessThanOrEqual(14);
  });

  it("picking the width or opacity it already has records nothing", () => {
    useApp.getState().addShape({ kind: "rect", x1: 0, y1: 0, x2: 1, y2: 1, width: 2, opacity: 0.5 });
    useApp.setState({ history: [] });
    const items = shapeMenuItems(useApp.getState().shapes[0]!.id, shapeConv)!;
    for (const list of ["Width", "Opacity"]) sub(items, list).forEach((i) => "checked" in i && i.checked && "run" in i && i.run());
    expect(useApp.getState().history).toHaveLength(0);
    expect(sub(items, "Width").some((i) => "checked" in i && i.checked)).toBe(true);
  });
});
