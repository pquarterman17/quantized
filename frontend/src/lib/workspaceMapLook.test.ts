// A map view's `look` (lib/mapLook.ts) through the real `.dwk` pair and the real store: it is saved, restored on reopen,
// validated on read (a hand-edited value never throws and never draws something other than the default), and a view
// without one serializes byte for byte as it did before the field existed. Undo takes a look back in one step.

import { describe, expect, it } from "vitest";

import { DEFAULT_MAP_VIEW, type MapViewState } from "./mapView";
import type { Dataset } from "./types";
import { parseWorkspace, serializeWorkspace } from "./workspace";
import { applyMapLook } from "../components/overlays/figuredialogs/mapLookApply";
import { useApp } from "../store/useApp";

const ds = (id: string): Dataset => ({ id, name: id, data: { time: [0, 1], values: [[1, 2], [3, 4]], labels: ["a", "b"], units: ["", ""], metadata: {} } });
const LOOK = { palette: { name: "plasma", reverse: true, under: "#ff00ff", centre: 2 }, bar: { side: "left", title: "Counts", step: 2 } } as const;
const VIEW: MapViewState = { ...DEFAULT_MAP_VIEW, look: LOOK as never };
const text = (v: unknown) => serializeWorkspace({ datasets: [ds("a")], mapViews: { a: v as MapViewState } });

describe("map look persistence", () => {
  it("round-trips and reaches the store on reopen", () => {
    expect(parseWorkspace(text(VIEW)).mapViews?.a.look).toEqual(LOOK);
    useApp.getState().loadWorkspace(parseWorkspace(text(VIEW)));
    expect(useApp.getState().mapViews.a.look).toEqual(LOOK);
  });

  it("a view that only has a look is not 'the default', so it is saved", () => {
    expect(JSON.parse(text(VIEW)).mapViews.a.look).toEqual(LOOK);
  });

  it("a view with no look serializes exactly as before (no key)", () => {
    const doc = JSON.parse(text({ ...DEFAULT_MAP_VIEW, colormap: "magma" }));
    expect(Object.keys(doc.mapViews.a)).not.toContain("look");
  });

  it("a hand-edited look is cleaned on read: junk is dropped, the neighbours are kept", () => {
    const doc = JSON.parse(text({ ...VIEW, colormap: "gray", colorLimits: [1, 2] }));
    doc.mapViews.a.look = { palette: { name: "nope", under: "red", stops: "x" }, bar: { side: "up", width: "wide", step: -1, title: 5 } };
    const view = parseWorkspace(JSON.stringify(doc)).mapViews?.a;
    expect(view?.look).toBeUndefined();
    expect(view?.colormap).toBe("gray");
    expect(view?.colorLimits).toEqual([1, 2]);
  });

  it("a look that is not an object never throws", () => {
    for (const bad of [5, "x", [], [1, 2], true]) {
      const doc = JSON.parse(text({ ...VIEW, colormap: "gray" }));
      doc.mapViews.a.look = bad;
      expect(() => parseWorkspace(JSON.stringify(doc))).not.toThrow();
      expect(parseWorkspace(JSON.stringify(doc)).mapViews?.a.look).toBeUndefined();
    }
  });

  it("applyMapLook is one undo step and a no-op when nothing changes", () => {
    useApp.setState({ datasets: [ds("a")], mapViews: {}, history: [], future: [] });
    applyMapLook("a", LOOK as never);
    applyMapLook("a", JSON.parse(JSON.stringify(LOOK)));
    expect(useApp.getState().history).toHaveLength(1);
    expect(useApp.getState().mapViews.a.look).toEqual(LOOK);
    useApp.getState().undo();
    expect(useApp.getState().mapViews.a?.look).toBeUndefined();
    applyMapLook("a", undefined);
    expect(useApp.getState().history).toHaveLength(0);
  });
});
