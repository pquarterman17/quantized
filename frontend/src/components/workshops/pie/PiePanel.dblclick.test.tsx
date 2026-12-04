// The Pie window's real path: the preview comes from the map route, a
// double-click on the picture opens the popup on the slice under the pointer
// (the wedges the server reported, in the picture's own pixels, scaled from the
// shown size), a double-click on empty paper opens it on no slice, and Export
// sends the body the preview was drawn from.

import type { ReactNode } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Dataset } from "../../../lib/types";
import { useFigureDialog } from "../../../store/figureDialogs";
import { useApp } from "../../../store/useApp";
import PiePanel from "./PiePanel";

const http = vi.hoisted(() => ({ postJSON: vi.fn(), postDownload: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../../../lib/api/http", async (orig) => ({ ...(await orig<typeof import("../../../lib/api/http")>()), ...http }));
vi.mock("../../overlays/ToolWindow", () => ({
  default: ({ title, children }: { title: string; children: ReactNode }) => <section aria-label={title}>{children}</section>,
}));

const SHEET: Dataset = {
  id: "d1", name: "soil.dat",
  data: { time: [0, 1, 2], values: [[60], [30], [10]], labels: ["amount"], units: [""], metadata: { x_category_labels: ["alpha", "beta", "gamma"] } },
};
// a 600 x 400 picture: the pie centred at (300, 200), radius 150; alpha the right half, beta the upper-left quarter, gamma the lower-left
const WEDGES = [
  { ring: 0, index: 0, cx: 300, cy: 200, r0: 0, r1: 150, a0: -90, a1: 90 },
  { ring: 0, index: 1, cx: 300, cy: 200, r0: 0, r1: 150, a0: 90, a1: 180 },
  { ring: 0, index: 2, cx: 300, cy: 200, r0: 0, r1: 150, a0: 180, a1: 270 },
];

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  http.postJSON.mockReset().mockResolvedValue({ image: "iVBORw0KGgo=", wedges: WEDGES });
  http.postDownload.mockClear();
  useFigureDialog.setState({ open: null });
  useApp.setState({ datasets: [SHEET], activeId: "d1", pie: undefined, history: [], future: [] });
  // jsdom lays nothing out: the picture is 600 x 400 itself and shown at half that size
  Object.defineProperty(HTMLImageElement.prototype, "naturalWidth", { configurable: true, get: () => 600 });
});
afterEach(() => vi.useRealTimers());

async function shown() {
  render(<PiePanel />);
  await act(async () => { await vi.advanceTimersByTimeAsync(400); });
  const img = await screen.findByAltText("Pie chart preview");
  img.getBoundingClientRect = () => ({ left: 10, top: 20, width: 300, height: 200, right: 310, bottom: 220, x: 10, y: 20, toJSON: () => ({}) });
  return img;
}
// a click at the shown position of picture pixel (px, py)
const at = (px: number, py: number) => ({ clientX: 10 + px / 2, clientY: 20 + py / 2 });

describe("Pie window", () => {
  it("asks the map route for the preview, with the saved options in the body", async () => {
    useApp.setState({ pie: { startAngle: 30, slices: { beta: { pull: 12 } } } });
    await shown();
    const [path, body] = http.postJSON.mock.calls.at(-1)!;
    expect(path).toBe("/api/export/pie-figure-map");
    expect(body).toMatchObject({ labels: ["alpha", "beta", "gamma"], start_angle: 30, pull: [0, 0.12, 0], fmt: "png" });
  });

  it("a double-click on a slice opens the popup on that slice", async () => {
    const img = await shown();
    fireEvent.doubleClick(img, at(380, 200)); // right of the centre: alpha
    expect(useFigureDialog.getState().open).toMatchObject({ kind: "pie", slice: 0, labels: ["alpha", "beta", "gamma"], keys: ["alpha", "beta", "gamma"] });
    fireEvent.doubleClick(img, at(250, 140)); // upper left: beta
    expect(useFigureDialog.getState().open).toMatchObject({ slice: 1 });
    fireEvent.doubleClick(img, at(250, 260)); // lower left: gamma
    expect(useFigureDialog.getState().open).toMatchObject({ slice: 2 });
  });

  it("a double-click on the paper opens the popup on no slice; so does the button", async () => {
    const img = await shown();
    fireEvent.doubleClick(img, at(20, 20));
    expect(useFigureDialog.getState().open).toMatchObject({ kind: "pie", slice: null });
    useFigureDialog.setState({ open: null });
    fireEvent.click(screen.getByRole("button", { name: "Pie options…" }));
    expect(useFigureDialog.getState().open).toMatchObject({ kind: "pie", slice: null });
  });

  it("Export sends the body the preview was drawn from", async () => {
    useApp.setState({ pie: { clockwise: false, labelPlace: "beside" } });
    await shown();
    const preview = { ...http.postJSON.mock.calls.at(-1)![1] };
    delete preview.dpi;
    fireEvent.click(screen.getByRole("button", { name: "Export" }));
    await waitFor(() => expect(http.postDownload.mock.calls.length).toBe(1));
    const sent = { ...http.postDownload.mock.calls[0][1] };
    expect({ ...sent, fmt: "png" }).toEqual(preview);
  });
});
