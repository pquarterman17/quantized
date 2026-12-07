import { describe, expect, it } from "vitest";

import { withMenuState } from "../commands/menuState";
import type { Action } from "../store/commands";
import { gridSwitchPatch, plotGridOn, type PlotGridState } from "./statGridSwitch";

const page = (over: Partial<PlotGridState> = {}): PlotGridState => ({
  statMode: false,
  polarMode: false,
  showGrid: true,
  xFmt: {} as PlotGridState["xFmt"],
  yFmt: {} as PlotGridState["yFmt"],
  ...over,
});

describe("plot grid state", () => {
  it("an untouched statistics plot reads off even though the page showGrid is on", () => {
    expect(plotGridOn(page({ statMode: true }))).toBe(false);
    expect(plotGridOn(page())).toBe(true);
  });

  it("a polar plot follows the page, not the statistics axes", () => {
    expect(plotGridOn(page({ statMode: true, polarMode: true }))).toBe(true);
  });

  it("turning a statistics grid on writes both axes' major grid and leaves the page alone", () => {
    const st = page({ statMode: true });
    const patch = gridSwitchPatch(st, true);
    expect(patch.showGrid).toBeUndefined();
    expect(plotGridOn({ ...st, ...patch })).toBe(true);
    expect(plotGridOn({ ...st, ...gridSwitchPatch({ ...st, ...patch }, false) })).toBe(false);
  });

  it("an X-Y plot's switch is the page showGrid", () => {
    expect(gridSwitchPatch(page(), false)).toEqual({ showGrid: false });
  });

  it("the Plot menu's Grid lines tick agrees with what the statistics plot draws", () => {
    const st = page({ statMode: true });
    const [grid] = withMenuState([{ id: "grid" } as Action], (() => st) as unknown as Parameters<typeof withMenuState>[1]);
    expect(typeof grid.checked === "function" ? grid.checked() : grid.checked).toBe(false);
  });
});
