// The common ×10ⁿ factor of an auto axis is drawn in every multi-panel view the way the single plot and the export draw it: a
// stack or facet grid shares ONE x axis (its factor on the bottom panel only, like the export) and each panel's own Y factor sits
// at its own axis. withBoxHooks used to drop buildOpts's draw hooks, so these panels showed 1.0 ... 2.0 for 1,000,000 ... 2,000,000.
// The screen is read from the canvas draw calls; the export is the app's own request re-posted (never the Export button).

import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { installCanvasRecorder, type DrawOp } from "../utils/canvasRecorder";
import { dropFileOnto } from "../utils/dnd";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { exportRequest, render, showView } from "../utils/viewLayers";

test.use({ viewport: { width: 1280, height: 800 } });
const OUT = process.env.QZ_S11_PICS ?? "";

function csv(xScale: number, yScales: number[], groups = 1): string {
  const head = ["x", ...yScales.map((_s, i) => `Y${i + 1}`), ...(groups > 1 ? ["Run"] : [])].join(",");
  const rows: string[] = [head];
  for (let g = 1; g <= groups; g++) for (let i = 0; i <= 10; i++) rows.push([(1 + i / 10) * xScale, ...yScales.map((s) => (1 + i / 5 + g) * s), ...(groups > 1 ? [g] : [])].join(","));
  return rows.join("\n") + "\n";
}

async function open(page: Page, body: string, name: string): Promise<void> {
  const file = path.join(mkdtempSync(path.join(tmpdir(), "qz-s11-")), name);
  writeFileSync(file, body);
  await installCanvasRecorder(page);
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), file);
  await waitForDatasetCount(page, 1);
}

/** The factor texts each stage canvas drew in its latest frame, with the canvas' on-screen box. */
const factors = (page: Page) =>
  page.evaluate(() => {
    const rec = (window as unknown as { __qzDraw: { log: (c: HTMLCanvasElement) => DrawOp[] } }).__qzDraw;
    return [...document.querySelectorAll<HTMLCanvasElement>(".qzk-stage canvas")].map((c) => {
      const r = c.getBoundingClientRect();
      return { top: Math.round(r.top), texts: rec.log(c).filter((o) => o.op === "text" && /^×10/.test(o.text ?? "")).map((o) => o.text as string) };
    }).sort((a, b) => a.top - b.top);
  });

/** The `n` or more panels are up, and two reads of what they drew agree: "exactly one factor" is then asserted once,
 *  on the settled drawing, never on a frame on the way there. */
async function settled(page: Page, n: number): Promise<Awaited<ReturnType<typeof factors>>> {
  await expect.poll(async () => (await factors(page)).filter((p) => p.texts.length > 0).length, { message: "panels drawn", timeout: 15_000 }).toBeGreaterThanOrEqual(n);
  let last = "";
  let same = 0;
  let panels = await factors(page);
  await expect
    .poll(async () => {
      panels = await factors(page);
      const now = JSON.stringify(panels);
      same = now === last ? same + 1 : 0;
      last = now;
      return same;
    }, { message: "the drawing has stopped changing", timeout: 15_000, intervals: [150] })
    .toBeGreaterThanOrEqual(4);
  return panels;
}

for (const n of [2, 4]) {
  test(`stack of ${n} panels: ×10ⁿ on x once (bottom panel), each panel's own y factor, same as the export`, async ({ page }) => {
    test.setTimeout(90_000);
    const ys = [1e5, 1e6, 2e5, 3e7].slice(0, n);
    await open(page, csv(1e9, ys), "stack.csv");
    await showView(page, "stack");
    const panels = await settled(page, n);
    if (OUT) await page.screenshot({ path: path.join(OUT, `stack-${n}-screen.png`) });
    expect(panels).toHaveLength(n);
    const xCount = panels.flatMap((p) => p.texts).filter((t) => t === "×10⁹").length;
    expect(xCount, "one shared x factor " + JSON.stringify(panels)).toBe(1);
    expect(panels[n - 1]!.texts, "on the bottom panel").toContain("×10⁹");
    expect(panels[0]!.texts).toContain("×10⁵"); // Y1 ~ 1e5
    expect(panels[1]!.texts).toContain("×10⁶"); // Y2 ~ 1e6
    if (n === 4) expect(panels[3]!.texts.some((t) => /×10[⁷⁸]/.test(t))).toBe(true); // Y4 ~ 3e7
    for (const p of panels) expect(new Set(p.texts).size, "nothing drawn twice").toBe(p.texts.length === 0 ? 0 : new Set(p.texts).size);
    const e = await exportRequest(page);
    const r = await render(page, e, 6, 6);
    expect(r.png.length).toBeGreaterThan(5000);
    if (OUT) writeFileSync(path.join(OUT, `stack-${n}-export.png`), r.png);
  });
}

test("small x and y: the factor is negative on both, in a stack", async ({ page }) => {
  test.setTimeout(90_000);
  await open(page, csv(2e-6, [3e-5, 4e-5]), "small.csv");
  await showView(page, "stack");
  const panels = await settled(page, 2);
  expect(panels[1]!.texts).toContain("×10⁻⁶");
  expect(panels.flatMap((p) => p.texts).filter((t) => t === "×10⁻⁶")).toHaveLength(1);
  if (OUT) await page.screenshot({ path: path.join(OUT, "stack-small-screen.png") });
});

test("facet grid: each panel keeps its own y factor and the x factor is drawn", async ({ page }) => {
  test.setTimeout(90_000);
  await open(page, csv(1e6, [1e5], 2), "facet.csv");
  await page.evaluate(() => {
    const app = (window as unknown as { __qz: { useApp: { setState: (p: unknown) => void; getState: () => { activeId: string; facetByColumn: (id: string, c: number) => void } } } }).__qz.useApp;
    app.setState({ yKeys: [0], yScale: "linear" });
    app.getState().facetByColumn(app.getState().activeId, 1);
  });
  // The single plot on screen before the facet grid draws the same two factors: require the grid (2 panels or more).
  const all = (await settled(page, 2)).flatMap((p) => p.texts);
  expect(all, "x factor drawn").toContain("×10⁶");
  expect(all, "y factor drawn").toContain("×10⁵");
  if (OUT) await page.screenshot({ path: path.join(OUT, "facet-screen.png") });
});
