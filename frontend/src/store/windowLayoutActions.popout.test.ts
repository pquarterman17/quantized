// A one-of-a-kind window (Style, Data, Analysis) that is out in a desktop window of its own is not drawn by the layout, and the
// layout is not touched: it keeps the place the window comes back to.
import { afterEach, describe, expect, it } from "vitest";

import { dock, emptyLayout } from "../lib/windowLayout/ops";
import { isSingleWindow, setPopOut } from "./popouts";
import { isShown } from "./windowLayoutActions";

const entry = () => ({ win: window, doc: document, body: document.body, close: () => undefined });
afterEach(() => (["style", "data", "analysis", "peaks"] as const).forEach((id) => setPopOut(id, null)));

describe("isShown with a window out", () => {
  for (const ref of ["style", "data", "analysis"] as const) {
    it(`${ref} is hidden while out and shown again after, with the layout object unchanged`, () => {
      const layout = dock(emptyLayout(), ref, "right");
      expect(isShown(layout, ref, [])).toBe(true);
      setPopOut(ref, entry());
      expect(isShown(layout, ref, [])).toBe(false);
      expect(layout.placements[ref]?.slot).toBe("right"); // the place it returns to
      setPopOut(ref, null);
      expect(isShown(layout, ref, [])).toBe(true);
    });
  }
  it("knows which windows can go out", () => {
    expect(["style", "data", "analysis", "plot:a", "tool:peaks"].map(isSingleWindow)).toEqual([true, true, true, true, false]); // a plot window can go out since 5b
  });
});
