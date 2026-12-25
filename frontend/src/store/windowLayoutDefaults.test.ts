// Walkthrough U1 and U2 through the real store path (reopenRef / dockRef / setLayoutMode / the .dwk codec):
//  U1: a window that opens into the right column keeps a usable height; a column that cannot give it floats it.
//  U2: a narrow window starts with Style closed, not floating over the plot; a saved layout is restored as saved
//      and a Library collapse widens the desk.
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { MIN_COLUMN_WINDOW_PX, TOOL_OPEN_FLOOR_PX, TOOL_OPEN_PX } from "../lib/windowLayout/columnFit";
import { DATA_SHARE } from "../lib/windowLayout/shares";
import { dock, emptyLayout, float, stackOf } from "../lib/windowLayout/ops";
import { parseWorkspace, serializeWorkspace } from "../lib/workspace";
import { windowLayoutForSave } from "../lib/workspaceWindowLayout";
import { checkInvariants } from "../test/windowLayoutInvariants";
import { seedProjectLayout } from "./windowLayoutRun";
import { dockRef, reopenRef } from "./windowLayoutActions";
import { useApp } from "./useApp";

const s = () => useApp.getState();
const L = () => s().windowLayout!;
let deskHeight = 824;
let rectSpy: { mockRestore: () => void };

function mountDesk(): void {
  const desk = document.createElement("div");
  desk.className = "qzk-wl-desk";
  document.body.append(desk);
  rectSpy = vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
    const h = this.classList.contains("qzk-wl-desk") ? deskHeight : 0;
    return { x: 0, y: 0, left: 0, top: 0, right: 1255, bottom: h, width: h ? 1255 : 0, height: h, toJSON: () => ({}) } as DOMRect;
  });
}

/** The default wide layout of one plot: Style docked right, Data and Analysis closed on the right. */
function wideDesk() {
  (window as { innerWidth: number }).innerWidth = 1500;
  useApp.setState({ plotWindows: [], focusedWindowId: null, layoutMode: "windows", windowLayout: null });
  s().setWindowLayout(seedProjectLayout(s()));
}

beforeEach(() => {
  localStorage.clear();
  deskHeight = 824;
  mountDesk();
});
afterEach(() => {
  rectSpy.mockRestore();
  document.body.innerHTML = "";
  (window as { innerWidth: number }).innerWidth = 1024;
});

const px = (ref: Parameters<typeof reopenRef>[0]) => Math.round(L().placements[ref]!.share * deskHeight);

describe("U1: a window opening into the right column keeps a usable height", () => {
  it("Data, Style and Analysis docked right each get at least the minimum on a normal desk", () => {
    wideDesk();
    reopenRef("data");
    reopenRef("analysis");
    checkInvariants(L());
    expect([...stackOf(L(), "right")].sort()).toEqual(["analysis", "data", "style"]);
    for (const r of ["style", "data", "analysis"] as const) expect(px(r), r).toBeGreaterThanOrEqual(MIN_COLUMN_WINDOW_PX);
  });

  it("on a short desk the newcomer is not crushed: the others give way", () => {
    deskHeight = 574;
    wideDesk();
    reopenRef("data");
    reopenRef("analysis");
    checkInvariants(L());
    expect(px("analysis")).toBeGreaterThanOrEqual(MIN_COLUMN_WINDOW_PX);
    expect(L().placements.analysis!.slot).toBe("right");
  });

  it("a fourth window the column cannot fit even with the others squeezed floats instead of opening under its minimum", () => {
    deskHeight = 574;
    wideDesk();
    reopenRef("data");
    reopenRef("analysis");
    s().setWindowLayout({ ...L(), placements: { ...L().placements, "tool:curvefit": { slot: "right", order: 3, share: 1, lastSlot: "right", open: false } } });
    deskHeight = 400; // three title-bar-sized neighbours (64 px each) still leave a tool under its minimum
    mountDesk();
    reopenRef("tool:curvefit");
    expect(L().placements["tool:curvefit"]).toMatchObject({ open: true, slot: null });
    expect([...stackOf(L(), "right")].sort()).toEqual(["analysis", "data", "style"]);
    for (const r of ["style", "data", "analysis"] as const) expect(px(r), r).toBeGreaterThan(50);
  });

  it("an explicit Dock right keeps the user's choice and still hands the window what is left", () => {
    deskHeight = 574;
    wideDesk();
    reopenRef("data");
    reopenRef("analysis");
    s().setWindowLayout(float(L(), "analysis"));
    dockRef("analysis", "right");
    expect(L().placements.analysis).toMatchObject({ open: true, slot: "right" });
    expect(px("analysis")).toBeGreaterThanOrEqual(MIN_COLUMN_WINDOW_PX);
    checkInvariants(L());
  });

  it("Data opening into the right column beside Style takes most of it (a 3-row grid at 1280x720 was unusable)", () => {
    document.body.innerHTML = "";
    wideDesk();
    reopenRef("data");
    expect(L().placements.data!.share).toBeCloseTo(DATA_SHARE, 6);
    expect(L().placements.data!.share).toBeGreaterThan(L().placements.style!.share);
  });
});

describe("U2: a narrow window does not float Style over the graph", () => {
  it("below the small-screen width Style starts closed (remembering the right edge) and nothing floats over the graph", () => {
    (window as { innerWidth: number }).innerWidth = 1000;
    useApp.setState({ plotWindows: [], focusedWindowId: null, layoutMode: "windows", windowLayout: null });
    const l = seedProjectLayout(s());
    checkInvariants(l);
    expect(l.placements.style).toMatchObject({ open: false, lastSlot: "right" });
    expect(l.z).not.toContain("style");
  });

  it("opening Style at a narrow width is the user's choice and still works", () => {
    (window as { innerWidth: number }).innerWidth = 1000;
    useApp.setState({ plotWindows: [], focusedWindowId: null, layoutMode: "windows", windowLayout: null });
    s().setWindowLayout(seedProjectLayout(s()));
    reopenRef("style");
    expect(L().placements.style!.open).toBe(true);
  });

  it("a wide window is unchanged: Style docks right", () => {
    wideDesk();
    expect(stackOf(L(), "right")).toEqual(["style"]);
  });

  it("a saved layout with Style open and floating is restored exactly as saved at a narrow width", async () => {
    (window as { innerWidth: number }).innerWidth = 1000;
    const mine = float(dock(emptyLayout(), "style", "right"), "style");
    useApp.setState({ layoutMode: "windows", windowLayout: mine });
    const file = serializeWorkspace({ ...s(), plotWindows: s().windowsForSave() });
    const saved = windowLayoutForSave(s())!;
    useApp.setState({ windowLayout: null });
    s().loadWorkspace(parseWorkspace(file, { width: 1000, height: 700 }));
    await s().setLayoutMode("windows");
    expect(L()).toEqual(saved);
    expect(L().placements.style).toMatchObject({ open: true, slot: null });
  });
});

describe("U2: collapsing the Library gives its width to the stage", () => {
  // jsdom has no layout, so the geometry itself is pinned two ways: the host's grid rule (the column becomes the
  // 28 px rail, and the desk takes `1fr`), and the Playwright spec e2e/specs/layout-library-collapse.spec.ts,
  // which measures the desk edges at 1360 and 1024 px. Both the docked centre (flex) and a full-desk floating plot
  // follow the desk, so no stored size holds the old width.
  it("the window layout's grid gives the collapsed Library's column to the desk, not to a fixed size", () => {
    const css = readFileSync(join(__dirname, "..", "components", "workshops", "windowlayout", "windowlayout.css"), "utf8");
    // Changed on purpose: a collapsed Library leaves the shared 36px icon strip (--strip-w), no longer a 28px rail.
    expect(css).toMatch(/\.qzk-main\.wl\.lc\s*\{\s*grid-template-columns:\s*var\(--strip-w\) 1fr/);
    expect(css).toMatch(/\.qzk-main\.wl\s*\{\s*grid-template-columns:\s*var\(--lw, 210px\) 1fr/);
  });

  it("the collapse is a store toggle that does not touch the saved layout", () => {
    wideDesk();
    const before = L();
    useApp.setState({ leftCollapsed: false });
    s().toggleLeft();
    expect(s().leftCollapsed).toBe(true);
    expect(L()).toBe(before);
    s().toggleLeft();
    expect(s().leftCollapsed).toBe(false);
    expect(L()).toBe(before);
  });
});

describe("G1: a tool the user opens gets usable room", () => {
  it("Curve Fit opening beside Style, Data and Analysis on a 720-class desk gets TOOL_OPEN_PX, the others a title bar and more", () => {
    deskHeight = 595;
    wideDesk();
    reopenRef("data");
    reopenRef("analysis");
    s().setWindowLayout({ ...L(), placements: { ...L().placements, "tool:curvefit": { slot: "right", order: 3, share: 1, lastSlot: "right", open: false } } });
    reopenRef("tool:curvefit");
    expect(L().placements["tool:curvefit"]).toMatchObject({ open: true, slot: "right" });
    expect(px("tool:curvefit")).toBeGreaterThanOrEqual(TOOL_OPEN_PX - 2);
    for (const r of ["style", "data", "analysis"] as const) expect(px(r), r).toBeGreaterThanOrEqual(TOOL_OPEN_FLOOR_PX - 2);
    checkInvariants(L());
  });
});
