import { describe, expect, it } from "vitest";

import { activate, activeTab, close, dock, emptyLayout, float, focusWindow, setStacked, tabsOf } from "./ops";
import { resizeShares } from "../../components/workshops/windowlayout/layoutGeometry";
import { sanitizeWindowLayout } from "./sanitize";

const three = () => dock(dock(dock(emptyLayout(), "style", "right"), "tool:curvefit", "right"), "tool:peaks", "right");

describe("dock tabs", () => {
  it("shares an edge as tabs in dock order, the newest in front", () => {
    const l = three();
    expect(tabsOf(l, "right")).toEqual(["style", "tool:curvefit", "tool:peaks"]);
    expect(activeTab(l, "right")).toBe("tool:peaks");
    expect(tabsOf(dock(l, "plot:w1", "centre"), "centre")).toEqual([]);
  });

  it("focusing a window behind brings its tab forward; floating windows leave the dock", () => {
    const l = focusWindow(three(), "tool:curvefit");
    expect(activeTab(l, "right")).toBe("tool:curvefit");
    expect(activate(l, "tool:curvefit")).toBe(l);
    expect(tabsOf(float(l, "tool:curvefit"), "right")).toEqual(["style", "tool:peaks"]);
  });

  it("closing the front tab brings its neighbour forward", () => {
    expect(activeTab(close(focusWindow(three(), "tool:curvefit"), "tool:curvefit"), "right")).toBe("tool:peaks");
    expect(activeTab(close(three(), "tool:peaks"), "right")).toBe("tool:curvefit");
  });

  it("restores the order and front tab, and loads a layout saved before tabs", () => {
    const l = focusWindow(three(), "tool:curvefit");
    const saved = JSON.parse(JSON.stringify(l)) as Record<string, unknown>;
    expect(sanitizeWindowLayout(saved).layout?.tabs).toEqual({ right: "tool:curvefit" });
    delete saved.tabs;
    const old = sanitizeWindowLayout(saved).layout!;
    expect(tabsOf(old, "right")).toEqual(["style", "tool:curvefit", "tool:peaks"]);
    expect(activeTab(old, "right")).toBe("style");
  });

  it("drops a front tab that is not docked there", () => {
    const l = { ...three(), tabs: { right: "tool:nope", left: "style" } };
    expect(sanitizeWindowLayout(l).layout?.tabs).toBeUndefined();
  });
});

describe("the tab group's share of an edge", () => {
  const share = (l: ReturnType<typeof emptyLayout>, ref: "plot:w" | "style" | "tool:peaks" | "tool:curvefit") => l.placements[ref]!.share;
  const half = () => dock(dock(emptyLayout(), "plot:w", "right"), "style", "right");

  it("does not shrink a plot on the same edge when tabs open, close or float", () => {
    const l = dock(dock(half(), "tool:peaks", "right"), "tool:curvefit", "right");
    expect(share(l, "plot:w")).toBeCloseTo(0.5);
    expect(share(close(l, "tool:peaks"), "plot:w")).toBeCloseTo(0.5);
    expect(share(float(l, "style"), "plot:w")).toBeCloseTo(0.5);
    expect(share(dock(l, "tool:curvefit", "bottom"), "plot:w")).toBeCloseTo(0.5);
  });

  it("stacks a window out of the tabs and back, keeping the choice in a saved layout", () => {
    const l = setStacked(three(), "style", true);
    expect(tabsOf(l, "right")).toEqual(["tool:curvefit", "tool:peaks"]);
    expect(share(l, "style")).toBeCloseTo(0.5);
    expect(activate(l, "style")).toBe(l);
    const loaded = sanitizeWindowLayout(JSON.parse(JSON.stringify(l))).layout!;
    expect(loaded.placements.style?.stacked).toBe(true);
    const back = setStacked(l, "style", false);
    expect(tabsOf(back, "right")).toContain("style");
    expect(activeTab(back, "right")).toBe("style");
    expect(dock(l, "style", "left").placements.style?.stacked).toBeUndefined();
    expect(dock(close(l, "style"), "style", "right").placements.style?.stacked).toBe(true);
  });
});

describe("the splitter between a plot and the tab cell", () => {
  it("moves the whole group, past half of the edge", () => {
    const l = dock(dock(dock(dock(emptyLayout(), "plot:w", "right"), "style", "right"), "tool:peaks", "right"), "tool:curvefit", "right");
    const next = resizeShares(l, "right", "plot:w", "tool:curvefit", 200, 800);
    expect(next.placements["plot:w"]!.share).toBeCloseTo(0.75);
    const tabs = tabsOf(next, "right").reduce((sum, r) => sum + next.placements[r]!.share, 0);
    expect(tabs).toBeCloseTo(0.25);
  });
});
