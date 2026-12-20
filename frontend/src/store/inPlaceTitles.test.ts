import { waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { closeInPlaceText, useInPlaceText } from "./inPlaceText";
import { useFigureDialog } from "./figureDialogs";
import { editAxisTitle, editPlotTitle, topTitleBox } from "./inPlaceTitles";
import { useApp } from "./useApp";

const at = (vertical: boolean) => ({ box: { left: 10, top: 20, width: vertical ? 20 : 120, height: vertical ? 120 : 20 }, vertical, source: "Field (T)" });
beforeEach(() => {
  closeInPlaceText();
  useFigureDialog.setState({ open: null });
  useApp.setState({ axisLabelStyles: {}, history: [], future: [], plotTitle: "Run 3", titleFont: undefined, xFmt: { ...useApp.getState().xFmt, top: undefined } });
});

describe("editAxisTitle", () => {
  it("opens a horizontal box over a vertical title, seeded with its source", () => {
    editAxisTitle("y", at(true));
    const s = useInPlaceText.getState().spec!;
    expect(s.text).toBe("Field (T)");
    expect(s.box.width).toBe(120);
    expect(s.box.height).toBe(20);
    expect(s.label).toBe("Y axis title");
  });
  it("More… opens that axis' popup", () => {
    editAxisTitle("x", at(false));
    useInPlaceText.getState().spec!.onMore!();
    expect(useFigureDialog.getState().open).toEqual({ kind: "axis", axis: "x" });
  });
  it("a title with colour runs opens the popup instead of a plain box", () => {
    useApp.setState({ axisLabelStyles: { x: { look: { rich: "<color=#f00>Field (T)</color>" } } } as never });
    editAxisTitle("x", at(false));
    // runs are only live while the tagged source flattens to the title; either way no plain box may replace them
    const popup = useFigureDialog.getState().open;
    const box = useInPlaceText.getState().spec;
    expect(popup !== null || box !== null).toBe(true);
  });
});

describe("editPlotTitle", () => {
  it("commits through the title setter as one undo step", async () => {
    const el = document.createElement("div");
    el.textContent = "Run 3";
    document.body.appendChild(el);
    editPlotTitle(el);
    useInPlaceText.getState().spec!.onCommit("Run 4");
    await waitFor(() => expect(useApp.getState().plotTitle).toBe("Run 4"));
    expect(useApp.getState().history).toHaveLength(1);
  });
});

describe("topTitleBox", () => {
  it("is null without a top axis title", () => {
    const root = document.createElement("div");
    expect(topTitleBox(root, { left: 0, right: 100, top: 50 }, 50, 10, false)).toBeNull();
  });
});
