import { beforeEach, describe, expect, it } from "vitest";
import { newLegendRefusal } from "./moreLegends";
import { useApp } from "./useApp";

describe("a second legend and an X break", () => {
  beforeEach(() => useApp.setState({ composition: null, xFmt: { ...useApp.getState().xFmt, breaks: undefined, breakLook: undefined } }));

  it("is allowed when the break is saved but drawn as neither panels nor one axis", () => {
    useApp.setState({ xFmt: { ...useApp.getState().xFmt, breaks: [[1, 2]] } });
    expect(newLegendRefusal()).toBeNull();
  });
  it("is refused while the break is drawn as panels", () => {
    useApp.setState({ composition: { kind: "break" } as never });
    expect(newLegendRefusal()).toMatch(/Break panels/);
  });
  it("is refused while the break is drawn as one broken axis", () => {
    useApp.setState({ xFmt: { ...useApp.getState().xFmt, breaks: [[1, 2]], breakLook: { one: true, rows: [] } } });
    expect(newLegendRefusal()).toMatch(/axis break/);
  });
});
