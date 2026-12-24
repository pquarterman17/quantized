import { describe, expect, it } from "vitest";

import { activate, activeTab, close, dock, emptyLayout, float, focusWindow, tabsOf } from "./ops";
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
