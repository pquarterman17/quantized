// The Inspector card treats an imported Origin curve's symbol size like the curve popup does: it shows Origin's number,
// a typed size and a new shape re-derive the drawn size from it (lib/originSymbolPopup.ts); any other curve is untouched.

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";

import type { Dataset, SeriesStyle } from "../../lib/types";
import { useApp } from "../../store/useApp";
import SeriesStyleCard from "./SeriesStyleCard";

const DS: Dataset = {
  id: "d1",
  name: "ds",
  data: { time: [0, 1], values: [[1, 2], [3, 4]], labels: ["A", "B"], units: ["", ""], metadata: {} },
};
const IMPORTED: SeriesStyle = { marker: true, markerShape: "circle", markerSize: 12, originPt: { markerSize: 12, symbolSize: 10 } };
const size = () => screen.getAllByPlaceholderText("5")[0] as HTMLInputElement;
const shape = () => screen.getAllByTitle("Marker shape")[0] as HTMLSelectElement;
const style = () => useApp.getState().seriesStyles[0];

describe("Inspector card: Origin symbol size", () => {
  beforeEach(() => useApp.setState({ seriesStyles: { 0: IMPORTED }, history: [], future: [] }));

  it("shows Origin's number; a shape change and a typed size draw it at the shape's ratio", async () => {
    render(<SeriesStyleCard active={DS} />);
    expect(size().value).toBe("10");
    fireEvent.change(shape(), { target: { value: "square" } });
    await waitFor(() => expect(style()?.markerSize).toBe(10));
    expect(style()).toMatchObject({ markerShape: "square", originPt: { markerSize: 10, symbolSize: 10 } });
    expect(size().value).toBe("10");
    fireEvent.change(shape(), { target: { value: "circle" } });
    await waitFor(() => expect(style()?.markerSize).toBe(12));
    fireEvent.change(size(), { target: { value: "20" } });
    await waitFor(() => expect(style()?.markerSize).toBe(24));
    expect(style()?.originPt).toMatchObject({ symbolSize: 20, markerSize: 24 });
  });

  it("a curve that is not Origin's, or no longer Origin's size, keeps the number as typed and the shape change synchronous", () => {
    useApp.setState({ seriesStyles: { 0: { marker: true, markerShape: "circle", markerSize: 8 } } });
    render(<SeriesStyleCard active={DS} />);
    expect(size().value).toBe("8");
    fireEvent.change(shape(), { target: { value: "square" } });
    expect(style()).toMatchObject({ markerShape: "square", markerSize: 8 });
    fireEvent.change(size(), { target: { value: "9" } });
    expect(style()?.markerSize).toBe(9);
  });
});
