// GUI_REDESIGN_PLAN 3.3: the shape and text menus list only that object's
// commands, within 14 rows.

import { beforeEach, describe, expect, it } from "vitest";

import { useApp } from "../../store/useApp";
import { names, rows } from "../../test/plotMenuCtx";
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
    expect(names(items)).toEqual(["#Rect", "#Stroke", "@swatches", "#Fill", "@swatches", "Width", "Opacity", "Dashed", "Pin to page", "—", "Format shape…", "Delete"]);
    expect(rows(items)).toBeLessThanOrEqual(14);
  });
});
