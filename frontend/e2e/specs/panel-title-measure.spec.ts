// A multi-panel stage cuts a y title only when it really does not fit, judged by the title's MEASURED width
// (`lib/panelBandScale.ts` once used a 0.58 em average that cut "difference (arb. units)" to "difference (arb….",
// while the export drew it whole). Needs the owner's XMCD project, supplied by the caller and never committed:
// QZ_E2E_XMCD (a COPY of test-data/origin/XMCD.opj). With QZ_SHOTS_DIR set the screen picture is written there.
// Not `@core`.

import fs from "node:fs";
import path from "node:path";

import { expect, test } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { classicLayout, gotoApp } from "../utils/harness";

const XMCD = process.env.QZ_E2E_XMCD;
const SHOTS = process.env.QZ_SHOTS_DIR;

test("XMCD GraphT10668all keeps its whole y titles at 1360x768", async ({ page }) => {
  test.skip(!XMCD || !fs.existsSync(XMCD), "QZ_E2E_XMCD not set");
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    const w = window as never as { __drawn: string[] };
    w.__drawn = [];
    const orig = CanvasRenderingContext2D.prototype.fillText;
    CanvasRenderingContext2D.prototype.fillText = function (this: CanvasRenderingContext2D, t: string, ...r: number[]) {
      w.__drawn.push(t);
      return (orig as (...a: unknown[]) => void).call(this, t, ...r);
    } as typeof orig;
  });
  await page.setViewportSize({ width: 1360, height: 768 });
  await classicLayout(page);
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), XMCD!, "application/octet-stream");
  await expect.poll(() => page.evaluate(() => (window as never as { __qz: { useApp: { getState: () => { originFigures: unknown[] } } } }).__qz.useApp.getState().originFigures.length), { timeout: 40_000 }).toBeGreaterThan(0);
  await page.evaluate(() => {
    const app = (window as never as { __qz: { useApp: { getState: () => { originFigures: { id: string; figure: { name: string } }[]; applyOriginFigure: (id: string) => void } } } }).__qz.useApp;
    const hit = app.getState().originFigures.find((f) => f.figure.name === "GraphT10668all");
    if (!hit) throw new Error("GraphT10668all not in the project");
    app.getState().applyOriginFigure(hit.id);
  });
  await page.waitForTimeout(2500);
  if (SHOTS) {
    fs.mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: path.join(SHOTS, "title-measure.png") });
  }
  // what uPlot drew: the whole title, never its ellipsized cut
  const drawn = await page.evaluate(() => (window as never as { __drawn: string[] }).__drawn);
  expect(drawn).toContain("difference (arb. units)");
  expect(drawn.filter((t) => /^difference \(arb.*…$/.test(t))).toEqual([]);
});
