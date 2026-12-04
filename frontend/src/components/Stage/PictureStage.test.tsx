// The picture stage through the real store: it shows only for a dataset holding a picture, the toolbar edits the picture block (each one
// undo step), an invalid limit is refused with its reason and writes nothing, the grey matrix and the figure export have their buttons.
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { readPicture } from "../../lib/picture";
import type { Dataset } from "../../lib/types";
import { askParams } from "../../store/paramDialog";
import { useApp } from "../../store/useApp";
import PictureStage from "./PictureStage";

vi.mock("../../store/paramDialog", () => ({ askParams: vi.fn() }));

const picture = { v: 1, png: "iVBORw0KGgo=", width: 400, height: 300, shownWidth: 200, shownHeight: 150, mode: "RGB", notes: ["stored at 200 x 150 px (reduced from 400 x 300)"], x: [0, 400], y: [0, 300] };
const ds = (): Dataset => ({ id: "p1", name: "shot.png", data: { time: [0, 1, 2, 3], values: [[0], [0], [0], [0]], labels: ["Z"], units: [""], metadata: { is2D: true, picture } } });
const block = () => readPicture(useApp.getState().datasets[0]!.data.metadata)!;

beforeEach(() => {
  vi.mocked(askParams).mockReset();
  useApp.setState({ datasets: [ds()], activeId: "p1", history: [], future: [], status: "" });
});

describe("PictureStage", () => {
  it("says what the picture is and that it was reduced", () => {
    render(<PictureStage datasetId="p1" />);
    expect(screen.getByRole("toolbar", { name: "Picture" })).toHaveTextContent("400 × 300 px, true colour, stored at 200 × 150");
  });

  it("renders nothing for a dataset without a picture, or with a malformed one", () => {
    useApp.setState({ datasets: [{ ...ds(), data: { ...ds().data, metadata: { picture: { v: 1 } } } }] });
    const { container } = render(<PictureStage datasetId="p1" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("the Scale bar button toggles it, one undo step each way", async () => {
    render(<PictureStage datasetId="p1" />);
    fireEvent.click(screen.getByRole("button", { name: "Scale bar" }));
    await waitFor(() => expect(block().scaleBar).toBeDefined());
    expect(useApp.getState().history).toHaveLength(1);
    act(() => useApp.getState().undo());
    expect(block().scaleBar).toBeUndefined();
  });

  it("Set X and Y writes the limits and titles; reversed limits are allowed", async () => {
    vi.mocked(askParams).mockResolvedValueOnce({ x0: 0, x1: 50, y0: 40, y1: 0, ux: "nm", uy: "nm", xl: "width (nm)", yl: "Y (px)" });
    render(<PictureStage datasetId="p1" />);
    fireEvent.click(screen.getByRole("button", { name: "Set X and Y…" }));
    await waitFor(() => expect(block().x).toEqual([0, 50]));
    expect(block().y).toEqual([40, 0]);
    expect(block().xUnit).toBe("nm");
    expect(block().yUnit).toBe("nm");
    expect(block().xLabel).toBe("width (nm)");
    expect(block().yLabel).toBeUndefined(); // "Y (px)" was the automatic title of the old unit: it follows the new one, "Y (nm)"
    expect(block().png).toBe(picture.png); // the picture itself is never rewritten
  });

  it("refuses equal limits with the reason and writes nothing", async () => {
    vi.mocked(askParams).mockResolvedValueOnce({ x0: 5, x1: 5, y0: 0, y1: 1, ux: "px", uy: "px", xl: "", yl: "" });
    render(<PictureStage datasetId="p1" />);
    fireEvent.click(screen.getByRole("button", { name: "Set X and Y…" }));
    await waitFor(() => expect(useApp.getState().status).toContain("must differ"));
    expect(block().x).toEqual([0, 400]);
    expect(useApp.getState().history).toHaveLength(0);
  });

  it("Add note adds one at the asked position; Clear notes removes them, each one undo step", async () => {
    vi.mocked(askParams).mockResolvedValueOnce({ text: "grain", x: 120, y: 80 });
    render(<PictureStage datasetId="p1" />);
    fireEvent.click(screen.getByRole("button", { name: "Add note…" }));
    await waitFor(() => expect(block().texts).toEqual([{ x: 120, y: 80, text: "grain" }]));
    fireEvent.click(await screen.findByRole("button", { name: "Clear notes" }));
    await waitFor(() => expect(block().texts).toBeUndefined());
    expect(useApp.getState().history).toHaveLength(2);
  });

  it("an empty note is not added", async () => {
    let asked!: () => void;
    const done = new Promise<void>((resolve) => { asked = resolve; });
    vi.mocked(askParams).mockImplementationOnce(() => { asked(); return Promise.resolve({ text: "   ", x: 1, y: 1 }); });
    render(<PictureStage datasetId="p1" />);
    fireEvent.click(screen.getByRole("button", { name: "Add note…" }));
    await done;
    await act(async () => { await Promise.resolve(); });
    expect(block().texts).toBeUndefined();
    expect(useApp.getState().history).toHaveLength(0);
  });

  it("the scale bar follows the units: refused with the reason when X and Y differ, and dropped from view when a unit is changed under it", async () => {
    render(<PictureStage datasetId="p1" />);
    fireEvent.click(screen.getByRole("button", { name: "Scale bar" }));
    await waitFor(() => expect(block().scaleBar).toBeDefined());
    expect(block()).not.toHaveProperty("scaleBar.unit"); // the bar stores no unit of its own
    vi.mocked(askParams).mockResolvedValueOnce({ x0: 0, x1: 400, y0: 0, y1: 300, ux: "nm", uy: "px", xl: "", yl: "" });
    fireEvent.click(screen.getByRole("button", { name: "Set X and Y…" }));
    expect(await screen.findByText(/No scale bar: X is in nm and Y in px/)).toBeInTheDocument();
    // off, then on again with different units: refused, nothing written
    fireEvent.click(screen.getByRole("button", { name: "Scale bar" }));
    await waitFor(() => expect(block().scaleBar).toBeUndefined());
    const writes = useApp.getState().history.length;
    fireEvent.click(screen.getByRole("button", { name: "Scale bar" }));
    await waitFor(() => expect(useApp.getState().status).toContain("No scale bar"));
    expect(useApp.getState().history).toHaveLength(writes);
    expect(block().scaleBar).toBeUndefined();
  });

  it("has the grey matrix and export buttons", () => {
    render(<PictureStage datasetId="p1" />);
    expect(screen.getByRole("button", { name: "Grey matrix" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Export…" })).toBeEnabled();
  });
});
