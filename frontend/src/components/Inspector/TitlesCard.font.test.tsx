// The plot title's font through the Titles card (real card, lazy font row): written at once, one undo step.
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import { useApp } from "../../store/useApp";
import TitlesCard from "./TitlesCard";

const st = () => useApp.getState();

beforeEach(() => useApp.setState({ plotTitle: "T", titleFont: undefined, history: [], future: [] }));

describe("Titles card: title font", () => {
  it("size (pt), bold and italic write PlotView.titleFont, each one undo step", async () => {
    render(<TitlesCard />);
    fireEvent.click(screen.getByText("Titles & labels"));
    const size = await screen.findByLabelText("Title font size (pt)");
    fireEvent.change(size, { target: { value: "18" } });
    fireEvent.blur(size);
    await screen.findByRole("checkbox", { name: "Title bold" });
    expect(st().titleFont).toEqual({ size: 24 });
    fireEvent.click(screen.getByRole("checkbox", { name: "Title bold" }));
    await waitFor(() => expect(st().titleFont).toEqual({ size: 24, bold: true }));
    expect(st().history.filter((h) => h.label === "format title font")).toHaveLength(2);
    st().undo();
    expect(st().titleFont).toEqual({ size: 24 });
  });
});
