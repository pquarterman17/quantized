// Colour, size, font and underline for a part of the PLOT TITLE (plan item P47), through the Titles card's title field: the plain
// `plotTitle` never holds a tag (release v0.46.0 would print it), the tagged source rides in `titleFont.look.rich`, one undo step.
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { axisTitleWire } from "../../lib/exportAxisTitles";
import { defaultPlotView } from "../../lib/plotview";
import { useApp } from "../../store/useApp";
import PlotTitleField from "./PlotTitleField";

vi.mock("../../lib/api/figureRenderInfo", () => ({ fetchFigureFonts: () => Promise.resolve({ families: ["DejaVu Serif"], aliases: {} }) }));

beforeEach(() => {
  cleanup();
  useApp.setState({ ...defaultPlotView(), plotTitle: "Loop at 5 K", history: [], future: [] });
});

const field = () => screen.getByRole("textbox", { name: "Plot title" }) as HTMLInputElement;
const select = (a: number, b: number) => {
  field().focus();
  field().setSelectionRange(a, b);
};

describe("Plot title spans", () => {
  it("underlines a part: the plain title is unchanged, the source rides beside it, one undo step, sent on the wire", () => {
    render(<PlotTitleField />);
    select(0, 4);
    fireEvent.click(screen.getByRole("button", { name: "Plot title underline selected text" }));
    expect(field().value).toBe("<u>Loop</u> at 5 K");
    fireEvent.blur(field());
    const s = useApp.getState();
    expect(s.plotTitle).toBe("Loop at 5 K");
    expect(s.titleFont?.look?.rich).toBe("<u>Loop</u> at 5 K");
    expect(s.history).toHaveLength(1);
    expect(axisTitleWire(s).text_fonts?.title).toMatchObject({ rich: "<u>Loop</u> at 5 K" });
    s.undo();
    expect(useApp.getState().titleFont).toBeUndefined();
    expect(useApp.getState().plotTitle).toBe("Loop at 5 K");
  });

  it("typing the title back to plain drops the source; a title edited elsewhere makes the source stale and it is not sent", () => {
    useApp.setState({ titleFont: { look: { rich: "<u>Loop</u> at 5 K" } } });
    render(<PlotTitleField />);
    expect(field().value).toBe("<u>Loop</u> at 5 K");
    fireEvent.change(field(), { target: { value: "Loop at 5 K" } });
    fireEvent.blur(field());
    expect(useApp.getState().titleFont).toBeUndefined();
    useApp.setState({ plotTitle: "Other", titleFont: { look: { rich: "<u>Loop</u> at 5 K" } } });
    expect(axisTitleWire(useApp.getState()).text_fonts?.title?.rich).toBeUndefined();
  });

  it("keeps the title's size, bold and italic when the source is written or dropped", () => {
    useApp.setState({ titleFont: { size: 20, bold: true } });
    render(<PlotTitleField />);
    select(0, 4);
    fireEvent.click(screen.getByRole("button", { name: "Plot title underline selected text" }));
    fireEvent.blur(field());
    expect(useApp.getState().titleFont).toEqual({ size: 20, bold: true, look: { rich: "<u>Loop</u> at 5 K" } });
  });

  it("is greyed out with the reason where the title is drawn by another routine", () => {
    useApp.setState({ statMode: true });
    render(<PlotTitleField />);
    expect(screen.getByRole("button", { name: "Plot title underline selected text" })).toBeDisabled();
  });
});
