// Shrinking the browser window re-fits a docked column (columnRefit.ts).
import { describe, expect, it } from "vitest";

import { checkInvariants } from "../../test/windowLayoutInvariants";
import { MIN_COLUMN_WINDOW_PX } from "./columnFit";
import { refitColumns } from "./columnRefit";
import { dock, emptyLayout } from "./ops";
import { giveShare } from "./shares";
import type { WindowLayoutV1, WindowRef } from "./types";

const px = (l: WindowLayoutV1, r: WindowRef, len: number) => Math.round(l.placements[r]!.share * len);

const column = (): WindowLayoutV1 => {
  let l = dock(emptyLayout(), "plot:a", "centre");
  l = dock(l, "style", "right");
  l = dock(l, "data", "right");
  return dock(l, "analysis", "right");
};

const twoWindows = (): WindowLayoutV1 => dock(dock(dock(emptyLayout(), "plot:a", "centre"), "style", "right"), "data", "right");

describe("refitColumns", () => {
  it("a window that had its minimum keeps it when the desk gets shorter", () => {
    const l = giveShare(twoWindows(), "data", 0.7); // Style 30%: 247 px of 824
    const after = refitColumns(l, 824, 600); // 30% is now 180 px
    checkInvariants(after);
    expect(px(l, "style", 600)).toBeLessThan(MIN_COLUMN_WINDOW_PX);
    expect(px(after, "style", 600)).toBeGreaterThanOrEqual(MIN_COLUMN_WINDOW_PX - 1);
    expect(px(after, "data", 600)).toBeGreaterThan(MIN_COLUMN_WINDOW_PX);
  });

  it("is the same layout when nothing fell under the minimum, and when the desk grows", () => {
    const l = column();
    expect(refitColumns(l, 900, 880)).toBe(l);
    expect(refitColumns(l, 600, 900)).toBe(l);
    expect(refitColumns(l, 0, 500)).toBe(l);
  });

  it("a window the user had dragged under the minimum is left alone", () => {
    const l = giveShare(column(), "data", 0.1); // 82 px of 824: the user's size
    const after = refitColumns(l, 824, 700);
    expect(after.placements["data"]!.share).toBe(l.placements["data"]!.share);
  });
});
