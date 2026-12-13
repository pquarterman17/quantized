// Picking viridis over an imported Origin page must take over from the page's colours (the toolbar and the right-click
// menu write through `setMapColormap(…, overPage)`), as ONE undo step, surviving a `.dwk` round trip and the export.
import { beforeEach, describe, expect, it } from "vitest";

import { COLORMAPS, type RGB } from "../lib/colormap";
import { DEFAULT_MAP_VIEW, EMPTY_MAP_VIEWS, mapViewFor } from "../lib/mapView";
import { cleanMapViews } from "../lib/mapViewClean";
import { sanitizeMapViews } from "../lib/mapViewSanitize";
import { serializeMapViews } from "../lib/mapViewSerialize";
import { pagePaletteInUse, resolveCmap } from "../lib/mapLook";
import { lookBody } from "../components/Stage/mapLookExport";
import { pickColormap } from "./mapColormapPick";
import { useApp } from "./useApp";

const PAGE: RGB[] = [[247, 251, 255], [8, 48, 107]];
const view = () => mapViewFor(useApp.getState().mapViews, "ds-1");

beforeEach(() => {
  useApp.setState({ mapViews: EMPTY_MAP_VIEWS, history: [], future: [] });
});

describe("picking viridis over an imported page", () => {
  it("records the pick, so the page's colours stop drawing", () => {
    useApp.getState().setMapColormap("ds-1", "viridis", true);
    expect(view().colormap).toBe("viridis");
    expect(view().look?.palette?.name).toBe("viridis");
    expect(resolveCmap(view().colormap, PAGE, view().look?.palette)).toEqual([...COLORMAPS.viridis]);
  });

  it("is ONE undo step and Undo restores the page's own colours", () => {
    useApp.getState().setMapColormap("ds-1", "viridis", true);
    expect(useApp.getState().history).toHaveLength(1);
    useApp.getState().undo();
    expect(view()).toBe(DEFAULT_MAP_VIEW);
    expect(resolveCmap(view().colormap, PAGE, view().look?.palette)).toBe(PAGE);
  });

  it("a repeated pick changes nothing and records nothing", () => {
    useApp.getState().setMapColormap("ds-1", "viridis", true);
    const after = useApp.getState().mapViews;
    useApp.getState().setMapColormap("ds-1", "viridis", true);
    expect(useApp.getState().mapViews).toBe(after);
    expect(useApp.getState().history).toHaveLength(1);
  });

  it("a later pick of another map is not overridden by the recorded viridis", () => {
    useApp.getState().setMapColormap("ds-1", "viridis", true);
    useApp.getState().setMapColormap("ds-1", "magma", true);
    expect(view().colormap).toBe("magma");
    expect(view().look).toBeUndefined();
    expect(resolveCmap(view().colormap, PAGE, view().look?.palette)).toBe("magma");
    // and back to viridis again: pinned again
    useApp.getState().setMapColormap("ds-1", "viridis", true);
    expect(view().look?.palette?.name).toBe("viridis");
  });

  it("magma -> viridis over a page also takes over (it used to fall back to the page's colours)", () => {
    useApp.getState().setMapColormap("ds-1", "magma", true);
    useApp.getState().setMapColormap("ds-1", "viridis", true);
    expect(resolveCmap(view().colormap, PAGE, view().look?.palette)).toEqual([...COLORMAPS.viridis]);
  });

  it("an ordinary map (no page) records nothing extra, and its default pick stays a no-op", () => {
    useApp.getState().setMapColormap("ds-1", "viridis", false);
    expect(useApp.getState().mapViews).toBe(EMPTY_MAP_VIEWS);
    expect(useApp.getState().history).toHaveLength(0);
    useApp.getState().setMapColormap("ds-1", "magma");
    expect(view().look).toBeUndefined();
  });

  it("keeps the rest of the look (reverse, bar) and drops only the name", () => {
    const v = { ...DEFAULT_MAP_VIEW, look: { palette: { name: "plasma", reverse: true }, bar: { title: "T" } } };
    expect(pickColormap(v, "magma", true).look).toEqual({ palette: { reverse: true }, bar: { title: "T" } });
    expect(pickColormap(v, "viridis", true).look).toEqual({ palette: { name: "viridis", reverse: true }, bar: { title: "T" } });
  });

  it("survives save and reopen of the .dwk, and an older release reads the same colours", () => {
    useApp.getState().setMapColormap("ds-1", "viridis", true);
    const json = JSON.parse(JSON.stringify(serializeMapViews(useApp.getState().mapViews)));
    const reopened = cleanMapViews(sanitizeMapViews(json, new Set(["ds-1"])));
    expect(reopened["ds-1"]?.look?.palette?.name).toBe("viridis");
    // every field is one the reader already had: no new key was written
    expect(Object.keys(json["ds-1"]).sort()).toEqual(["annotations", "colorLimits", "colormap", "logZ", "look", "slices"]);
    expect(resolveCmap(reopened["ds-1"]!.colormap, PAGE, reopened["ds-1"]!.look?.palette)).toEqual([...COLORMAPS.viridis]);
  });

  it("the export request draws viridis, not the page's list", () => {
    useApp.getState().setMapColormap("ds-1", "viridis", true);
    const v = view();
    expect(pagePaletteInUse(v.colormap, PAGE, v.look)).toBeUndefined();
    expect(lookBody(v.colormap, PAGE, false, v.look).cmap).toBe("viridis");
    // untouched: the page's list still goes out
    expect(pagePaletteInUse("viridis", PAGE, undefined)).toBe(PAGE);
  });
});
