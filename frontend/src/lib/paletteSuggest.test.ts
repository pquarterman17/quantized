// What the empty palette suggests follows the window the user is working in.

import { beforeEach, describe, expect, it } from "vitest";

import { useApp } from "../store/useApp";
import { paletteFocus, suggestedIds } from "./paletteSuggest";
import type { Dataset } from "./types";

const ds = { id: "d1", name: "a", data: { time: [0, 1], values: [[1], [2]], labels: ["m"], units: [""], metadata: {} } } as unknown as Dataset;
const s = () => useApp.getState();

describe("palette focus", () => {
  beforeEach(() => useApp.setState({ datasets: [ds], activeId: "d1", stageTab: "plot", layoutMode: "windows", windowLayout: null, plotWindows: [], focusedWindowId: null }));

  it.each(["worksheet", "map"] as const)("a raised %s window, though focus stays on the plot window", (kind) => {
    s().focusWindow(s().createWindow("d1"));
    const plot = s().focusedWindowId;
    const id = s().createDocumentWindow(kind, "d1");
    s().focusWindow(id);
    expect(s().focusedWindowId).toBe(plot);
    expect(paletteFocus(s())).toBe(kind);
    expect(suggestedIds()).toContain(kind === "map" ? "map-ops" : "add-column");
    s().raiseWindow(plot!);
    expect(paletteFocus(s())).toBe("graph");
    useApp.setState({ plotWindows: s().plotWindows.map((w) => (w.id === id ? { ...w, z: 999, winState: "minimized" } : w)) });
    expect(paletteFocus(s())).toBe("graph");
  });

  it("the Data window, when the keyboard was in it", () => {
    const frame = document.createElement("section");
    frame.setAttribute("data-wl-window", "data");
    const cell = frame.appendChild(document.createElement("button"));
    expect(paletteFocus(s(), cell)).toBe("worksheet");
  });

  it("nothing with no data; the classic stage tabs", () => {
    useApp.setState({ layoutMode: "classic", stageTab: "worksheet" });
    expect(paletteFocus(s())).toBe("worksheet");
    useApp.setState({ stageTab: "map" });
    expect(paletteFocus(s())).toBe("map");
    useApp.setState({ datasets: [] });
    expect(paletteFocus(s())).toBe("nothing");
  });
});
