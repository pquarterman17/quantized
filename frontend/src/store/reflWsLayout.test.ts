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
