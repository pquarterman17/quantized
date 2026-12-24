// The second X axis (item 54, P31) and the probability scale (P4) in the Axis popup: the top axis' own tick step, decimals and colour
// travel the whole path (draft, patch, sanitizer, undo, copy format, template), a formula that turns round is refused with the reason, and a
// probability axis says how many values it cannot draw.

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import FigureDialogs from "./FigureDialogs";
import { axisDraft, axisDraftErrors, axisPatch } from "../../../lib/axisDialogModel";
import { axisFmtParam } from "../../../lib/axisFormat";
import { sanitizeAxisExtras } from "../../../lib/axisFormatRead";
import { captureGraphFormat, graphFormatPatch, sanitizeGraphFormat } from "../../../lib/graphFormat";
import { defaultPlotView } from "../../../lib/plotview";
import { probOutside, probOutsideNote } from "../../../lib/probOutside";
import type { Dataset } from "../../../lib/types";
import { openFigureDialog, useFigureDialog } from "../../../store/figureDialogs";
import { useApp } from "../../../store/useApp";

const ds: Dataset = { id: "d", name: "d.csv", data: { time: [1, 2, 3, 4], values: [[0], [50], [100], [120]], labels: ["A"], units: [""], metadata: {} } };

beforeEach(() => {
  useFigureDialog.setState({ open: null });
  useApp.setState({ ...defaultPlotView(), datasets: [ds], activeId: "d", history: [], future: [], status: "", stageTab: "plot" });
});

const draftOf = (over: Partial<ReturnType<typeof axisDraft>>) => ({ ...axisDraft(defaultPlotView(), "x"), ...over });

describe("second X axis: step, decimals and colour", () => {
  it("round-trips through the draft and the sanitizer, and a blank field clears it", () => {
    const view = defaultPlotView();
    const p = axisPatch(view, "x", draftOf({ topKind: "linear", topFactor: "2", topStep: "5", topDigits: "1", topColor: "#CC0000" }));
    expect(p.xFmt?.top).toEqual({ kind: "linear", factor: 2, step: 5, digits: 1, color: "#cc0000" });
    expect(sanitizeAxisExtras(p.xFmt!).top).toEqual(p.xFmt?.top);
    const back = axisDraft({ ...view, ...p }, "x");
    expect([back.topStep, back.topDigits, back.topColor]).toEqual(["5", "1", "#cc0000"]);
    expect(axisPatch({ ...view, ...p }, "x", { ...back, topStep: "", topDigits: "", topColor: "" }).xFmt?.top).toEqual({ kind: "linear", factor: 2 });
  });

  it("fails closed on a bad step, decimals or colour", () => {
    const errs = (over: Partial<ReturnType<typeof axisDraft>>) => axisDraftErrors(draftOf({ topKind: "linear", ...over }), "x").join(" ");
    expect(errs({ topStep: "0" })).toMatch(/tick step must be above 0/);
    expect(errs({ topStep: "-2" })).toMatch(/tick step must be above 0/);
    expect(errs({ topDigits: "1.5" })).toMatch(/whole number from 0 to 12/);
    expect(errs({ topDigits: "13" })).toMatch(/whole number from 0 to 12/);
    expect(errs({ topColor: "red" })).toMatch(/#rrggbb/);
    expect(errs({ topStep: "2", topDigits: "0", topColor: "#00aa00" })).toBe("");
  });

  it("refuses a formula that turns round over the typed limits, and says where", () => {
    const e = axisDraftErrors(draftOf({ topKind: "expr", topExpr: "x^2", from: "-5", to: "5" }), "x").join(" ");
    expect(e).toMatch(/turns round near x = .*narrow the X limits/);
    expect(axisDraftErrors(draftOf({ topKind: "expr", topExpr: "x^2", from: "1", to: "5" }), "x")).toEqual([]);
  });

  it("travels in the export request, the copied format and a graph template", () => {
    const view = { ...defaultPlotView(), ...axisPatch(defaultPlotView(), "x", draftOf({ topKind: "reciprocal", topFactor: "1000", topStep: "0.5", topColor: "#cc0000" })) };
    expect(axisFmtParam(view.xFmt)?.top).toMatchObject({ step: 0.5, color: "#cc0000" });
    const fmt = sanitizeGraphFormat(JSON.parse(JSON.stringify(captureGraphFormat(view, [0]))));
    expect(graphFormatPatch(fmt!, [0], {}, defaultPlotView()).xFmt?.top).toMatchObject({ kind: "reciprocal", step: 0.5, color: "#cc0000" });
  });

  it("is one undo step in the real popup", () => {
    openFigureDialog({ kind: "axis", axis: "x" });
    render(<FigureDialogs />);
    fireEvent.change(screen.getByRole("combobox", { name: "X axis Shows" }), { target: { value: "linear" } });
    fireEvent.change(screen.getByRole("textbox", { name: "X axis Factor" }), { target: { value: "2" } });
    fireEvent.change(screen.getByRole("textbox", { name: "X axis Tick step" }), { target: { value: "0" } });
    expect(screen.getByRole("alert")).toHaveTextContent("tick step must be above 0");
    fireEvent.change(screen.getByRole("textbox", { name: "X axis Tick step" }), { target: { value: "4" } });
    fireEvent.change(screen.getByRole("textbox", { name: "X axis Decimals" }), { target: { value: "1" } });
    fireEvent.click(screen.getByRole("button", { name: "Apply" }));
    expect(useApp.getState().xFmt.top).toEqual({ kind: "linear", factor: 2, step: 4, digits: 1 });
    expect(useApp.getState().history).toHaveLength(1);
    useApp.getState().undo();
    expect(useApp.getState().xFmt.top).toBeUndefined();
  });
});

describe("probability scale: values it cannot draw are counted", () => {
  it("counts the values outside 0 to 100 % and the sentence names them", () => {
    expect(probOutside(ds.data, [0], "percent")).toEqual({ outside: 3, total: 4 });
    expect(probOutside(ds.data, [-1], "percent")).toEqual({ outside: 0, total: 4 });
    expect(probOutsideNote(ds.data, [0], "percent")).toBe("3 of 4 values lie outside 0 to 100 % and are not drawn.");
    expect(probOutsideNote(ds.data, [0], "fraction")).toBe("4 of 4 values lie outside 0 to 1 and are not drawn.");
    expect(probOutsideNote(ds.data, [-1], "percent")).toBeNull();
  });

  it("shows the note in the Y popup once a probability type is chosen, and not before", () => {
    useApp.setState({ yKeys: [0], xKey: null });
    openFigureDialog({ kind: "axis", axis: "y" });
    render(<FigureDialogs />);
    expect(screen.queryByText(/not drawn\./)).toBeNull();
    fireEvent.change(screen.getByRole("combobox", { name: "Y axis Type" }), { target: { value: "probitPct" } });
    expect(screen.getByText("3 of 4 values lie outside 0 to 100 % and are not drawn.")).toBeTruthy();
  });
});
