// The page preview against inputs that move under it: the focused window's statistics picks, and a slower, older build.
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { renderFigurePageBlob } from "../../../lib/api";
import type { PageSlot } from "../../../lib/figurepageActions";
import { useApp } from "../../../store/useApp";
import { panelFigure } from "./panelResolve";
import { usePagePreviewExport, type PagePreviewExportOutput } from "./usePagePreviewExport";

vi.mock("../../../lib/api", () => ({
  exportFigurePage: vi.fn(),
  renderFigurePageBlob: vi.fn().mockResolvedValue(new Blob(["png"], { type: "image/png" })),
}));
vi.mock("./panelResolve", () => ({ panelFigure: vi.fn(), panelRenderInputs: () => [] }));

const output: PagePreviewExportOutput = {
  rows: 1, cols: 1, style: "default", labelFormat: "a)" as never, labelPos: "nw" as never,
  layout: { placement: "grid" } as never, fmt: "pdf", dpi: 300, greyscale: false,
};
const slot = (id: string): PageSlot[] => [{ source: { kind: "window", id, name: id }, label: null, title: null }];
const settle = () => act(() => vi.advanceTimersByTimeAsync(500));

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(renderFigurePageBlob).mockClear();
  vi.mocked(panelFigure).mockReset().mockResolvedValue({} as never);
});
afterEach(() => vi.useRealTimers());

describe("usePagePreviewExport", () => {
  it("re-renders when the focused window's statistics picks change", async () => {
    useApp.setState({ focusedWindowId: "w1", plotWindows: [] });
    const slots = slot("w1");
    renderHook(() => usePagePreviewExport(slots, output));
    await settle();
    expect(renderFigurePageBlob).toHaveBeenCalledTimes(1);
    act(() => useApp.setState((s) => ({ statPicks: { ...s.statPicks } })));
    await settle();
    expect(renderFigurePageBlob).toHaveBeenCalledTimes(2);
  });

  it("ignores the refusal of a build that a newer slot assignment replaced", async () => {
    let finishOld: (v: null) => void = () => undefined;
    vi.mocked(panelFigure).mockImplementationOnce(() => new Promise((r) => { finishOld = r; }));
    const first = slot("gone");
    const second = slot("w2");
    const { result, rerender } = renderHook((slots: PageSlot[]) => usePagePreviewExport(slots, output), { initialProps: first });
    await settle(); // the old build is waiting on its panel
    rerender(second);
    await settle();
    expect(result.current.preview).not.toBeNull();
    await act(async () => finishOld(null));
    expect(result.current.error).toBeNull();
  });
});
