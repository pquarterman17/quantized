// The popup of one bracket placed by hand (plan item 53, S25) through the real dialog host: text, look and delete are ONE undo step per
// session, a wrong text is refused with the reason, and a saved record is validated where it is read.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { defaultPlotView } from "../../../lib/plotview";
import { cleanSigHand } from "../../../lib/sigHand";
import { resolveStatMarks } from "../../../lib/statMarks";
import { useFigureDialog } from "../../../store/figureDialogs";
import { addHandBracket } from "../../../store/sigHandActions";
import { useApp } from "../../../store/useApp";
import type { StatComparisonsParams, StatComparisonsState } from "../../Stage/useStatComparisons";
import { useHandBrackets } from "../../Stage/useHandBrackets";
import FigureDialogs from "./FigureDialogs";

class MockResizeObserver {
  observe(): void {}
  disconnect(): void {}
}
const rec = () => cleanSigHand(useApp.getState().statMarks.box?.sigHand);

beforeEach(() => {
  vi.stubGlobal("ResizeObserver", MockResizeObserver);
  useFigureDialog.setState({ open: null });
  useApp.setState({ ...defaultPlotView(), statMarks: {}, statPicks: {}, history: [], future: [] });
});

describe("the bracket popup", () => {
  const open = () => {
    addHandBracket("box", "a", "b");
    useApp.setState({ history: [], future: [] });
    useFigureDialog.setState({ open: { kind: "statSigHand", mode: "box", id: "h1" } });
    render(<FigureDialogs />);
  };

  it("OK saves text, colour-independent fields and line width as one undo step", async () => {
    open();
    fireEvent.change(await screen.findByLabelText("Bracket text"), { target: { value: "p = 0.03" } });
    const width = screen.getByLabelText("Bracket line width");
    fireEvent.change(width, { target: { value: "2" } });
    fireEvent.blur(width);
    const tip = screen.getByLabelText("Bracket tip length");
    fireEvent.change(tip, { target: { value: "4" } });
    fireEvent.blur(tip);
    fireEvent.click(screen.getByRole("button", { name: /^OK$/ }));
    await waitFor(() => expect(rec()[0]).toMatchObject({ text: "p = 0.03", lineWidth: 2, tip: 4 }));
    expect(useApp.getState().history).toHaveLength(1);
    useApp.getState().undo();
    expect(rec()[0]).toMatchObject({ text: "*" });
    expect(rec()[0].lineWidth).toBeUndefined();
  });

  it("refuses an empty text, with the reason, and saves nothing", async () => {
    open();
    fireEvent.change(await screen.findByLabelText("Bracket text"), { target: { value: " " } });
    expect(screen.getByRole("status")).toHaveTextContent("Type the text");
    fireEvent.click(screen.getByRole("button", { name: /^OK$/ }));
    expect(rec()[0].text).toBe("*");
    expect(useApp.getState().history).toHaveLength(0);
  });

  it("Delete removes the bracket in one undo step", async () => {
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Delete bracket" }));
    await waitFor(() => expect(rec()).toHaveLength(0));
    expect(useApp.getState().statMarks.box?.sigHand).toBeUndefined();
    useApp.getState().undo();
    expect(rec()).toHaveLength(1);
  });
});

describe("a saved list is validated where it is read", () => {
  it("drops wrong types, ranges, doubles and ids, and caps the list", () => {
    const good = { id: "h1", a: "a", b: "b", text: "*", y: 3, color: "#AA0000", lineWidth: 2, tip: 4, size: 9, bold: true };
    expect(cleanSigHand([good])[0]).toMatchObject({ color: "#aa0000", y: 3 });
    expect(cleanSigHand("x")).toEqual([]);
    expect(cleanSigHand([{ ...good, a: "b" }, { ...good, id: "" }, { ...good, text: "" }, { ...good, text: "x".repeat(41) }, { ...good, b: 3 }])).toEqual([]);
    expect(cleanSigHand([good, { ...good, id: "h2", a: "b", b: "a" }, { ...good, id: "h1", b: "c" }])).toHaveLength(1); // the same pair, and the same id
    const bad = cleanSigHand([{ ...good, y: Infinity, lineWidth: -1, tip: 11, size: 0, color: "red" }])[0];
    expect(bad).toEqual({ id: "h1", a: "a", b: "b", text: "*", bold: true });
    expect(cleanSigHand(Array.from({ length: 60 }, (_, i) => ({ id: `h${i}`, a: `a${i}`, b: `b${i}`, text: "*" })))).toHaveLength(40);
  });
});

describe("a plot nobody touched", () => {
  it("is returned as it came: the very same state object", () => {
    const auto = { draw: null, note: null, error: null, labels: [] } as StatComparisonsState;
    const p = { marks: resolveStatMarks("box", {}), draw: null, faceted: false, barSeries: 1, barStack: false, groupCol: null } as unknown as StatComparisonsParams;
    expect(renderHook(() => useHandBrackets(auto, p)).result.current).toBe(auto);
  });
});
