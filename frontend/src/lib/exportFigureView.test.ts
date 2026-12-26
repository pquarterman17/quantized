import { describe, expect, it, vi } from "vitest";

import { openPublicationPreview } from "./exportFigureView";
import type { StoreGet } from "./exportActive";

/** A store stub: `begin` is what beginFigurePublicationEdit returns, and it
 *  opens the view when it succeeds. */
function stub(begin: boolean) {
  const state = {
    figureBuilderOpen: false,
    figurePublicationSession: null,
    datasets: [],
    activeId: null,
    setStatus: vi.fn(),
    setFigureBuilderOpen: vi.fn(),
    beginFigurePublicationEdit: () => {
      if (begin) state.figureBuilderOpen = true;
      return begin;
    },
  };
  return (() => state) as unknown as StoreGet;
}

// Step 3.6: every opener shows the one "Export figure" window (the title itself is
// pinned by FigureBuilderView.test.tsx), so no per-opener label is left to track.
describe("openPublicationPreview", () => {
  it("opens a session on the focused plot window", () => {
    const s = stub(true);
    openPublicationPreview(s);
    expect(s().figureBuilderOpen).toBe(true);
  });

  it("previews the active view when there is no window to edit", () => {
    const s = stub(false);
    openPublicationPreview(s);
    expect(s().setFigureBuilderOpen).toHaveBeenCalledWith(true);
  });
});
