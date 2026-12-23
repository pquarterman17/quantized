import { beforeEach, describe, expect, it, vi } from "vitest";

describe("the left side's layout", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetModules();
  });

  it("starts on the Data tab, unfolded, and remembers the tab, the width and the folding", async () => {
    const a = await import("./reflWsLayout");
    expect(a.useReflWsLayout.getState()).toMatchObject({ tab: "data", folded: false, width: a.LEFT_DEFAULT });
    a.useReflWsLayout.getState().setTab("sample");
    a.useReflWsLayout.getState().setWidth(612.4);
    a.useReflWsLayout.getState().setFolded(true);
    vi.resetModules();
    const b = await import("./reflWsLayout");
    expect(b.useReflWsLayout.getState()).toMatchObject({ tab: "sample", width: 612, folded: true });
  });

  it("never goes narrower than its floor, and ignores a slot nobody wrote", async () => {
    localStorage.setItem("qz.reflWsLayout", JSON.stringify({ tab: "sample", width: 10, folded: "yes" }));
    const m = await import("./reflWsLayout");
    expect(m.useReflWsLayout.getState()).toMatchObject({ tab: "sample", width: m.LEFT_DEFAULT, folded: false });
    m.useReflWsLayout.getState().setWidth(100);
    expect(m.useReflWsLayout.getState().width).toBe(m.LEFT_MIN);
  });

  it("survives a store that cannot be read", async () => {
    localStorage.setItem("qz.reflWsLayout", "{not json");
    const m = await import("./reflWsLayout");
    expect(m.useReflWsLayout.getState().tab).toBe("data");
  });
});

describe("the SLD part's height", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetModules();
  });
  it("is the default share until the divider is moved, then remembered; null puts the default back; never below its floor", async () => {
    const a = await import("./reflWsLayout");
    expect(a.useReflWsLayout.getState().sldHeight).toBeNull();
    a.useReflWsLayout.getState().setSldHeight(333.4);
    a.useReflWsLayout.getState().setSldHeight(20);
    expect(a.useReflWsLayout.getState().sldHeight).toBe(a.SLD_MIN);
    a.useReflWsLayout.getState().setSldHeight(333.4);
    vi.resetModules();
    const b = await import("./reflWsLayout");
    expect(b.useReflWsLayout.getState().sldHeight).toBe(333);
    b.useReflWsLayout.getState().setSldHeight(null);
    expect(b.useReflWsLayout.getState().sldHeight).toBeNull();
    localStorage.setItem("qz.reflWsLayout", JSON.stringify({ sldHeight: 5 }));
    vi.resetModules();
    expect((await import("./reflWsLayout")).useReflWsLayout.getState().sldHeight).toBeNull();
  });
});
