// A page export says what the render could not honour, as the single-figure export does (X-Figure-Warnings).

import { beforeEach, describe, expect, it, vi } from "vitest";

const postDownloadHeaders = vi.hoisted(() => vi.fn());
vi.mock("./http", async (orig) => ({ ...(await orig<typeof import("./http")>()), postDownloadHeaders }));
const toast = vi.hoisted(() => vi.fn());
vi.mock("../../store/toasts", () => ({ toast }));

import { exportFigurePage } from "./figurePage";

describe("exportFigurePage", () => {
  beforeEach(() => {
    postDownloadHeaders.mockReset();
    toast.mockReset();
  });

  it("toasts each warning the page render carried", async () => {
    const note = "A results table has no free place on the plot";
    postDownloadHeaders.mockResolvedValue(new Headers({ "X-Figure-Warnings": JSON.stringify([note, "second"]) }));
    await exportFigurePage({ rows: 1, cols: 2, panels: [], fmt: "png" });
    expect(postDownloadHeaders).toHaveBeenCalledWith("/api/export/figure-page", expect.objectContaining({ rows: 1 }), "figure_page.png", undefined, undefined);
    expect(toast.mock.calls).toEqual([[note, "info"], ["second", "info"]]);
  });

  it("says nothing when the render had nothing to report", async () => {
    postDownloadHeaders.mockResolvedValue(new Headers());
    await exportFigurePage({ rows: 1, cols: 1, panels: [] });
    expect(toast).not.toHaveBeenCalled();
  });
});
