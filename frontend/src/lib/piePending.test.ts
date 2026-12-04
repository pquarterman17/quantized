// A Pie window that an Origin page opened goes with that page (the stale Pie window: RSOS_SC_CIR, then RSOS_SC_BAR, left the
// window drawing the second page's category numbers). A window the user opened by hand is never closed by a page.
import { beforeEach, describe, expect, it } from "vitest";

import { useAuxFigureStore } from "../components/workshops/ternary/auxFigureStore";
import { dropPagePie, releasePagePie, requestPie, takePie } from "./piePending";
import { openAuxFigure } from "./ternaryPending";

const PIE = { datasetId: "d1", labels: -1, values: [0], hole: 0 };

describe("dropPagePie", () => {
  beforeEach(() => {
    useAuxFigureStore.setState({ pieOpen: false });
    dropPagePie();
  });

  it("closes the Pie window a page opened, once, and forgets its pending request", () => {
    requestPie(PIE);
    expect(useAuxFigureStore.getState().pieOpen).toBe(true);
    dropPagePie();
    expect(useAuxFigureStore.getState().pieOpen).toBe(false);
    expect(takePie("d1")).toBeNull();
    useAuxFigureStore.setState({ pieOpen: true }); // the user opens it again by hand
    dropPagePie();
    expect(useAuxFigureStore.getState().pieOpen).toBe(true);
  });

  it("leaves alone a window opened by hand after the user closed the page's own", () => {
    requestPie(PIE);
    releasePagePie(); // the window's close button
    useAuxFigureStore.setState({ pieOpen: false });
    openAuxFigure("pieOpen");
    dropPagePie();
    expect(useAuxFigureStore.getState().pieOpen).toBe(true);
  });

  it("leaves a window the user opened by hand alone", () => {
    openAuxFigure("pieOpen");
    dropPagePie();
    expect(useAuxFigureStore.getState().pieOpen).toBe(true);
  });
});
