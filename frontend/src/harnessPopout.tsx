// Test-only (loaded lazily under `?harness`, with harnessSeam): put a plot into
// a window made by `window.open("")`, the shape of a desktop window of its own
// (plans/MULTI_WINDOW_PLAN.md). The real plot core renders into that document
// through its own React root, so a spec can draw, zoom and resize it there.
// Nothing in the app calls this.

import { createRef, useState } from "react";
import { createRoot } from "react-dom/client";
import type uPlot from "uplot";

import PlotViewport, { type PlotViewportProps } from "./components/Stage/PlotViewport";
import ContextMenu from "./components/overlays/ContextMenu";
import { trackDocument } from "./lib/focusedDoc";
import type { PlotPayload } from "./lib/plotdata";

const PAYLOAD: PlotPayload = {
  data: [[0, 1, 2, 3, 4, 5, 6, 7, 8, 9], [1, 4, 2, 8, 5, 7, 3, 9, 6, 10]],
  series: [{ label: "M", unit: "emu" }],
  xLabel: "Field",
  xUnit: "Oe",
};

/** The plot and, on a right click, a context menu (the real overlay), so a spec can see where each stands. */
function Probe({ plot }: { plot: PlotViewportProps }) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  return (
    <div style={{ position: "absolute", inset: 0 }} onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY }); }}>
      <PlotViewport {...plot} />
      <input id="qz-popout-field" aria-label="Field" style={{ position: "absolute", left: 4, bottom: 4, zIndex: 3 }} />
      {menu && <ContextMenu x={menu.x} y={menu.y} items={[{ label: "Probe item", run: () => undefined }]} help={{ label: "plots", query: "plot" }} onClose={() => setMenu(null)} />}
    </div>
  );
}

export function mountPlotIn(win: Window): { plotRef: { current: uPlot | null }; stop: () => void } {
  const doc = win.document;
  // The page's own stylesheets and theme, the way a window host copies them.
  for (const sheet of Array.from(document.styleSheets)) {
    if (!sheet.href) continue;
    const link = doc.createElement("link");
    link.rel = "stylesheet";
    link.href = sheet.href;
    doc.head.append(link);
  }
  doc.documentElement.className = document.documentElement.className;
  for (const a of Array.from(document.documentElement.attributes)) doc.documentElement.setAttribute(a.name, a.value);
  const host = doc.createElement("div");
  host.id = "qz-popout-root";
  host.style.cssText = "position:fixed;inset:0;";
  doc.documentElement.append(host);
  const plotRef = createRef<uPlot | null>() as { current: uPlot | null };
  const props = {
    displayPayload: PAYLOAD, plotRef, theme: "light", accent: "blue", peakWizardEdit: null, anchorEdit: null,
    width: 600, height: 400, yScale: "linear", xScale: "linear", tool: "zoom", onReadout: () => undefined,
  } as unknown as PlotViewportProps;
  const untrack = trackDocument(doc); // the app now listens, and opens its dialogs and menus, in this window too
  const root = createRoot(host);
  root.render(<Probe plot={props} />);
  return { plotRef, stop: () => { root.unmount(); untrack(); } };
}
