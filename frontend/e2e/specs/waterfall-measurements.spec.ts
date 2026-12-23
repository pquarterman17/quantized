// The cross sections of one neutron reflectometry measurement are never offset from each other: two polarized files, plotted together,
// stacked by the Waterfall and by Stack curves. What the app itself posts to export the figure (captured at the network, the save never
// reached) must carry equal offsets for ++ and -- of one file and a different one for the other file. Set QZ_SHOTS=<dir> to keep pictures:
// the canvas, and the PNG rendered from the very request the app posted.

import fs from "node:fs";

import { expect, type Page, test } from "@playwright/test";

import { exportView } from "../utils/exportView";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { clickMenuPath } from "../utils/menu";
import { runPaletteCommand } from "../utils/palette";

test.use({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });

type Store = { __qz: { useApp: { getState: () => { selectedIds: string[]; waterfall: number; setWaterfall: (v: number) => void; setYScale: (s: string) => void } } } };
type Wire = { waterfall_offsets?: number[]; waterfall_slots?: number[]; curve_offsets?: Record<string, number>[] };
const SHOTS = process.env.QZ_SHOTS;

function pnr(scale: number, tail: number): string {
  const out: string[] = [];
  for (const pol of ["++", "--"]) {
    out.push(`# "name": "film"`, `# "polarization": "${pol}"`, `# "columns": ["Qz", "Intensity", "uncertainty"]`, `# "units": ["1/Ang", "", ""]`);
    for (let i = 0; i < 60; i++) {
      const q = 0.01 + i * 0.002;
      const r = scale / (1 + (q / 0.03) ** 4);
      const v = pol === "++" ? r : r * (1 - tail * Math.min(1, q / 0.1));
      out.push(`${q.toFixed(4)} ${v.toFixed(6)} ${(v * 0.02).toFixed(6)}`);
    }
  }
  return out.join("\n") + "\n";
}

async function drop(page: Page, files: { name: string; text: string }[]): Promise<void> {
  const dt = await page.evaluateHandle((items) => {
    const d = new DataTransfer();
    for (const it of items) d.items.add(new File([it.text], it.name, { type: "text/plain" }));
    return d;
  }, files);
  const t = page.locator(".qzk-library");
  await t.dispatchEvent("dragenter", { dataTransfer: dt });
  await t.dispatchEvent("dragover", { dataTransfer: dt });
  await t.dispatchEvent("drop", { dataTransfer: dt });
}

/** The figure requests the app posts while `act` runs, each answered with an error so nothing is rendered or saved. */
async function capture(page: Page, act: () => Promise<void>): Promise<Wire[]> {
  const seen: Wire[] = [];
  const handler = (route: import("@playwright/test").Route) => {
    seen.push(route.request().postDataJSON() as Wire);
    return route.abort();
  };
  await page.route("**/api/export/figure", handler);
  await act();
  await expect.poll(() => seen.length, { timeout: 15_000 }).toBeGreaterThan(0);
  await page.unroute("**/api/export/figure", handler);
  return seen;
}

async function png(page: Page, body: Wire, name: string): Promise<void> {
  if (!SHOTS) return;
  const res = await page.request.post("/api/export/figure", { data: { ...body, fmt: "png", dpi: 150 } });
  expect(res.ok()).toBe(true);
  fs.writeFileSync(`${SHOTS}/${name}.png`, await res.body());
}

test("++ and -- of one file share their offset; the other file is apart (Waterfall and Stack curves, as the app exports them)", async ({ page }) => {
  test.setTimeout(120_000);
  await gotoApp(page);
  await drop(page, [{ name: "film_1T.refl", text: pnr(1, 0.4) }, { name: "film_5T.refl", text: pnr(0.5, 0.6) }]);
  await waitForDatasetCount(page, 2);
  const rows = page.locator("[data-ds-id]");
  await rows.first().click();
  await rows.last().click({ modifiers: ["Shift"] });
  await expect.poll(() => page.evaluate(() => (window as unknown as Store).__qz.useApp.getState().selectedIds.length)).toBe(2);
  await runPaletteCommand(page, "Waterfall…");
  await expect.poll(() => page.evaluate(() => (window as unknown as Store).__qz.useApp.getState().waterfall)).toBeGreaterThan(0);
  await expect(page.getByRole("slider", { name: "Waterfall" })).toBeVisible();
  await page.waitForTimeout(1200); // the lazy slots have landed and the canvas drew
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/waterfall-canvas.png` });

  // Waterfall: the quick dialog's own request (its Export is answered with an error at the network).
  await runPaletteCommand(page, "Export figure (quick dialog)…");
  const quick = page.getByRole("dialog", { name: "Export figure" });
  const posted = await capture(page, () => quick.getByRole("button", { name: "Export", exact: true }).click());
  const wf = posted[posted.length - 1];
  // These files open on a LOG axis: the waterfall lifts by decades, a factor per curve, the same for ++ and -- of one file.
  expect(wf.waterfall_offsets).toBeUndefined();
  expect(wf.waterfall_slots).toEqual([0, 0, 1, 1]);
  const f = wf.curve_offsets!.map((e) => e.y_factor ?? 1);
  expect(f[0]).toBe(1);
  expect(f[1]).toBe(1);
  expect(f[2]).toBeGreaterThan(1);
  expect(f[3]).toBe(f[2]);
  await png(page, wf, "waterfall-export");
  await page.keyboard.press("Escape");

  // The same plot on a LINEAR axis re-steps at once: an added step, equal within a measurement, no factor.
  await page.evaluate(() => (window as unknown as Store).__qz.useApp.getState().setYScale("linear"));
  await page.waitForTimeout(600);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/waterfall-canvas-linear.png` });
  await runPaletteCommand(page, "Export figure (quick dialog)…");
  const lin = (await capture(page, () => page.getByRole("dialog", { name: "Export figure" }).getByRole("button", { name: "Export", exact: true }).click())).pop()!;
  expect(lin.curve_offsets).toBeUndefined();
  const [a, b, c, d] = lin.waterfall_offsets!;
  expect([a, b]).toEqual([0, 0]);
  expect(c).toBeGreaterThan(0);
  expect(d).toBe(c);
  await page.keyboard.press("Escape");
  await page.evaluate(() => (window as unknown as Store).__qz.useApp.getState().setYScale("log"));

  // Stack curves: each curve's own offset, one per measurement.
  await page.evaluate(() => (window as unknown as Store).__qz.useApp.getState().setWaterfall(0));
  await runPaletteCommand(page, "Stack curves…");
  const dlg = page.getByRole("dialog", { name: "Stack curves" });
  await expect(dlg.getByRole("status")).toContainText("4 curves in 2 measurements");
  await dlg.getByRole("button", { name: "OK" }).click();
  await page.waitForTimeout(600);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/stack-canvas.png` });
  await page.getByRole("menuitem", { name: "File", exact: true }).click();
  const requests: Wire[] = [];
  await page.route("**/api/export/figure*", (route) => {
    if (route.request().method() === "POST") requests.push(route.request().postDataJSON() as Wire);
    return route.continue();
  });
  await clickMenuPath(page, "Export", "Export figure…");
  await expect(exportView(page).getByAltText("figure preview")).toBeVisible({ timeout: 20_000 });
  const st = requests.find((r) => r.curve_offsets?.length === 4);
  expect(st, `the preview request carries the stack (saw ${JSON.stringify(requests.map((r) => Object.keys(r).filter((k) => k.includes("offset"))))})`).toBeDefined();
  const own = (e: Record<string, number>) => e.y_factor ?? e.y_offset ?? 0;
  const [s0, s1, s2, s3] = st!.curve_offsets!.map(own);
  expect(s1).toBe(s0);
  expect(s3).toBe(s2);
  expect(s2).not.toBe(s0);
  await png(page, st!, "stack-export");
});
