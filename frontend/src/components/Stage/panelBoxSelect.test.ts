import { describe, expect, it } from "vitest";
import type uPlot from "uplot";

import { withBoxHooks } from "./panelBoxSelect";

describe("withBoxHooks", () => {
  it("keeps every hook buildOpts made (draw, ready, setSelect, setCursor, a future one) and adds setScale", () => {
    const draw = () => undefined, ready = () => undefined, setSelect = () => undefined, setCursor = () => undefined, future = () => undefined;
    const own = () => undefined, added = () => undefined;
    const opts = { hooks: { draw: [draw], ready: [ready], setSelect: [setSelect], setCursor: [setCursor], drawClear: [future], setScale: [own] } } as unknown as uPlot.Options;
    const hooks = withBoxHooks(opts, [added]);
    expect(hooks.draw).toEqual([draw]);
    expect(hooks.ready).toEqual([ready]);
    expect(hooks.setSelect).toEqual([setSelect]);
    expect(hooks.setCursor).toEqual([setCursor]);
    expect(hooks.drawClear).toEqual([future]);
    expect(hooks.setScale).toEqual([own, added]);
  });
  it("works on options with no hooks", () => {
    const added = () => undefined;
    expect(withBoxHooks({} as uPlot.Options, [added]).setScale).toEqual([added]);
  });
});
