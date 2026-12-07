// `buildOpts` copies the shapes plugin's options field by field, so a callback `ShapeEditOpts` declares but `buildOpts` does not pass
// is dead in the real app although the plugin's own tests pass (a double-click on an arrow opened nothing). This reads both sources
// and checks every `on*` callback is passed, then drives a double-click through the plugin `buildOpts` built.
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeAll, describe, expect, it, vi } from "vitest";
import type uPlot from "uplot";

import type { PlotPayload } from "./plotdata";
import { shapesSettled } from "./shapesLoader";
import { buildOpts } from "./uplotOpts";

const here = dirname(fileURLToPath(import.meta.url));
const src = (f: string) => readFileSync(join(here, f), "utf8");
const declared = (text: string, iface: string): string[] => {
  const start = text.indexOf(`export interface ${iface} {`);
  const end = text.indexOf("\n}", start);
  expect(start).toBeGreaterThan(-1);
  return [...text.slice(start, end).matchAll(/^ {2}(on[A-Z]\w*)\??:/gm)].map((m) => m[1]!);
};

describe("the shapes plugin gets every callback ShapeEditOpts declares", () => {
  it("each on* callback (except the draw commit, which has its own bridge) is passed by buildOpts", () => {
    // `buildOpts` hands the whole `shapeEdit` to the lazy `uplotShapePlugins.shapePlugins`, which copies each callback to the plugins
    const opts = src("uplotOpts.ts");
    const plugins = src("uplotShapePlugins.ts");
    expect(opts).toContain("edit: args.shapeEdit");
    expect(declared(src("uplotShapes.ts"), "ShapeEditOpts")).toContain("onOpen"); // the one that went missing
    const missing = declared(src("uplotShapes.ts"), "ShapeEditOpts")
      .filter((n) => n !== "onDrawCommit")
      .filter((n) => !plugins.includes(`${n}: a.edit?.${n}`));
    expect(missing).toEqual([]);
    expect(plugins).toContain("onDrawCommit: a.draw?.onDrawCommit");
  });
  it("and the annotation plugin gets every callback AnnotationEditOpts declares", () => {
    const opts = src("uplotOpts.ts");
    const missing = declared(src("annotationGeometry.ts"), "AnnotationEditOpts").filter((n) => !opts.includes(`${n}: args.annotationEdit?.${n}`));
    expect(missing).toEqual([]);
  });
});

describe("a double-click through buildOpts", () => {
  beforeAll(() => shapesSettled);
  const payload: PlotPayload = { data: [[0, 50, 100], [0, 50, 100]], series: [{ label: "y", unit: "" }], xLabel: "x", xUnit: "" };

  it("opens the shape's popup", () => {
    const onOpen = vi.fn();
    const opts = buildOpts(payload, {
      width: 100, height: 100, xScale: "linear", yScale: "linear", tool: "pointer", onReadout: vi.fn(),
      shapes: [{ id: "s1", kind: "arrow", x1: 10, y1: 50, x2: 90, y2: 50 }],
      shapeEdit: { selectedId: null, onSelect: vi.fn(), onOpen },
    } as never);
    const plugin = (opts.plugins ?? []).find((p) => p.hooks?.ready && p.hooks?.draw && (p.hooks as { ready?: unknown }).ready) as uPlot.Plugin;
    // the shapes plugin is the one whose ready hook reacts to a double press on the arrow
    const root = document.createElement("div");
    const over = document.createElement("div");
    root.appendChild(over);
    document.body.appendChild(root);
    const conv = (v: number, scale: string) => (scale === "x" ? v : 100 - v);
    const u = { root, over, ctx: { canvas: { width: 100, height: 100 } }, bbox: { left: 0, top: 0, width: 100, height: 100 }, valToPos: conv, posToVal: conv, redraw: vi.fn(), scales: { x: {}, y: {} } } as unknown as uPlot;
    for (const p of opts.plugins ?? []) {
      try { (p.hooks?.ready as ((u: uPlot) => void) | undefined)?.(u); } catch { /* other plugins need a real instance */ }
    }
    void plugin;
    const at = (e: MouseEvent, t: number) => { Object.defineProperty(e, "timeStamp", { value: t }); return e; };
    const press = (t: number) => { root.dispatchEvent(at(new MouseEvent("mousedown", { clientX: 50, clientY: 50, button: 0, bubbles: true, cancelable: true }), t)); document.dispatchEvent(at(new MouseEvent("mouseup", { clientX: 50, clientY: 50 }), t + 20)); };
    press(1000);
    expect(onOpen).not.toHaveBeenCalled();
    press(1200);
    expect(onOpen).toHaveBeenCalledWith("s1", expect.objectContaining({ toPage: expect.anything() }));
    document.body.innerHTML = "";
  });
});
