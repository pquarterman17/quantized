// P3.4 safe cancel: every figure-export wrapper forwards the caller's abort
// signal to the download transport, so a Cancel control can stop the render
// and a cancelled export saves no file. The corner, ternary and field
// wrappers were the last three in lib/api/figures.ts without one.

import { beforeEach, describe, expect, it, vi } from "vitest";

import { useToasts } from "../../store/toasts";
import { postDownload, postDownloadHeaders } from "./http";
import { exportCornerFigure, exportFieldFigure, exportTernaryFigure } from "./figures";

vi.mock("./http", () => ({
  postDownload: vi.fn().mockResolvedValue(undefined),
  postDownloadHeaders: vi.fn(),
  postBlob: vi.fn(),
  postJSON: vi.fn(),
}));

beforeEach(() => vi.clearAllMocks());

describe("figure export wrappers forward the abort signal (P3.4)", () => {
  it("corner passes its signal to postDownload", async () => {
    const signal = new AbortController().signal;
    const body = { samples: [[1]], param_names: ["a"] };
    await exportCornerFigure(body, signal);
    expect(postDownload).toHaveBeenCalledWith("/api/export/corner-figure", body, "corner.pdf", signal);
  });

  it("ternary passes its signal on and says what the render reported", async () => {
    vi.mocked(postDownloadHeaders).mockResolvedValue(new Headers({ "X-Figure-Warnings": '["Some rows did not sum to 1 or 100"]' }));
    const signal = new AbortController().signal;
    const body = { data: [[1, 0, 0]] };
    await exportTernaryFigure(body, signal);
    expect(postDownloadHeaders).toHaveBeenCalledWith("/api/export/ternary-figure", body, "ternary.pdf", signal);
    expect(useToasts.getState().toasts.map((t) => t.msg)).toContain("Some rows did not sum to 1 or 100");
  });

  it("field passes its signal to postDownload", async () => {
    const signal = new AbortController().signal;
    const body = { x_axis: [0, 1], y_axis: [0, 1], u_grid: [[1, 2], [3, 4]], v_grid: [[0, 0], [0, 0]] };
    await exportFieldFigure(body, signal);
    expect(postDownload).toHaveBeenCalledWith("/api/export/field-figure", body, "field.pdf", signal);
  });
});
