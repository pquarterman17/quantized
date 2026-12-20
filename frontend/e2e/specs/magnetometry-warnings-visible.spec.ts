// The warnings an analysis returns (an asymmetric loop, a missing branch) must be readable where the result is, not below a
// table the user has to scroll past. Real Chromium at 1280x720, the laptop size the panel must work at.

import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

test.use({ viewport: { width: 1280, height: 720 } });
test.beforeEach(async ({ page }) => {
  await classicLayout(page);
});

/** M-H loop CSV: `branches` = "both" (asymmetric: coercive fields 100 and 300) or "desc" (the descending sweep only). */
function loopCsv(branches: "both" | "desc"): string {
  const rows = ["H (Oe),M (emu)"];
  const hs = Array.from({ length: 81 }, (_, i) => 5000 - i * 125);
  for (const h of hs) rows.push(`${h},${Math.tanh((h + 300) / 600)}`);
  if (branches === "both") for (const h of [...hs].reverse().slice(1)) rows.push(`${h},${Math.tanh((h - 100) / 600)}`);
  return rows.join("\n") + "\n";
}

async function openHysteresis(page: Page, branches: "both" | "desc") {
  const dir = mkdtempSync(path.join(tmpdir(), "qz-u12-"));
  const file = path.join(dir, `loop-${branches}.csv`);
  writeFileSync(file, loopCsv(branches));
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), file);
  await waitForDatasetCount(page, 1);
  await runPaletteCommand(page, "Hysteresis");
  const win = page.locator(".qzk-win").filter({ has: page.getByText("Hysteresis", { exact: true }) }).first();
  await expect(win.getByText("Hc", { exact: true })).toBeVisible({ timeout: 15_000 });
  return win;
}

/** The element is inside its window's visible scroll viewport, and below the window's title (not scrolled out). */
async function fullyVisible(page: Page, el: ReturnType<Page["locator"]>): Promise<boolean> {
  return el.evaluate((node) => {
    const r = node.getBoundingClientRect();
    let p = node.parentElement;
    while (p) {
      const o = getComputedStyle(p).overflowY;
      const pr = p.getBoundingClientRect();
      if ((o === "auto" || o === "scroll" || o === "hidden") && (r.top < pr.top - 0.5 || r.bottom > pr.bottom + 0.5)) return false;
      p = p.parentElement;
    }
    return r.top >= 0 && r.bottom <= window.innerHeight;
  });
}

for (const branches of ["both", "desc"] as const) {
  test(`hysteresis warnings are visible without scrolling (${branches})`, async ({ page }) => {
    const win = await openHysteresis(page, branches);
    await page.screenshot({ path: test.info().outputPath(`u12-hysteresis-${branches}.png`) });
    const warn = win.locator("[data-analysis-warnings]");
    await expect(warn).toBeVisible();
    await expect(warn).toContainText(branches === "both" ? "Asymmetric loop" : "No ascending branch");
    expect(await fullyVisible(page, warn), "the warning is on screen as the panel opens").toBe(true);
    // ... and it sits above the table of numbers, so a longer table cannot push it away.
    const [wy, ty] = [(await warn.boundingBox())!.y, (await win.getByText("Hc", { exact: true }).boundingBox())!.y];
    expect(wy).toBeLessThan(ty);
  });
}
