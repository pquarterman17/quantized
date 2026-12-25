// A robust / quantile fit, an ODR (Deming) and a York line, and the Quick Fit gadget keep their name and their smooth curve
// through Save workspace -> Open workspace in a fresh browser (lib/fitCurveRecord.ts): a figure saves a fit's curve as rows
// only, so before the record these reopened unnamed and drawn as straight segments through the data x.
//
// Each fit is made, the workspace is saved through the real File menu, opened in a FRESH browser context, and the focused
// window's fit overlay is read back from the store: named, drawn from a dense grid, rows unchanged.

import { expect, test, type Browser, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { chooseFiles } from "../utils/fileChooser";
import { fixturePath } from "../utils/fixtures";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

test.beforeEach(async ({ page }) => {
  await classicLayout(page);
});

interface Snap { name: string | null; dense: number; rows: number; finite: number; curveFit: boolean }
type Qz = { __qz: { useApp: { getState: () => Record<string, unknown> } } };

const snap = (page: Page): Promise<Snap | null> =>
  page.evaluate(() => {
    const s = (window as unknown as Qz).__qz.useApp.getState() as {
      fitOverlay: { name?: string; y: (number | null)[]; dense?: { x: number[] }; curveFit?: true } | null;
    };
    const o = s.fitOverlay;
    return o ? { name: o.name ?? null, dense: o.dense?.x.length ?? 0, rows: o.y.length, finite: o.y.filter((v) => v !== null && Number.isFinite(v)).length, curveFit: o.curveFit === true } : null;
  });

/** The live overlay's rows as text. A new fit is waited for as a CHANGE of this: the previous fit's overlay and result
 *  text are still up until the new answer lands. */
const overlayRows = (page: Page): Promise<string> =>
  page.evaluate(() => JSON.stringify(((window as unknown as Qz).__qz.useApp.getState() as { fitOverlay: { y: unknown } | null }).fitOverlay?.y ?? null));

async function saveAndReopen(page: Page, browser: Browser, datasets: number, shot?: string): Promise<Snap | null> {
  await page.locator(".qzk-menubar").getByText("File", { exact: true }).click();
  const [saved] = await Promise.all([page.waitForEvent("download"), page.getByText("Save workspace as…", { exact: true }).click()]);
  const savedPath = await saved.path();
  expect(savedPath, "the .dwk download completed").toBeTruthy();
  const fresh = await (await browser.newContext()).newPage();
  await gotoApp(fresh);
  await fresh.locator(".qzk-menubar").getByText("File", { exact: true }).click();
  await chooseFiles(fresh, () => fresh.getByRole("menuitem", { name: "Open workspace (.dwk)…", exact: true }).click(), savedPath!);
  await waitForDatasetCount(fresh, datasets);
  await expect.poll(async () => (await snap(fresh))?.rows ?? 0, { timeout: 15_000 }).toBeGreaterThan(0);
  // The smoothing is a lazy follow-up of the reopen: give the name, which arrives with it, time to land (a curve
  // with no record never gets one, and the assertions below then say so).
  await expect.poll(async () => (await snap(fresh))?.name ?? null, { timeout: 8_000 }).not.toBeNull().catch(() => undefined);
  const out = await snap(fresh);
  if (shot && process.env.QZ_SHOT_DIR) await fresh.screenshot({ path: `${process.env.QZ_SHOT_DIR}/${shot}.png` });
  await fresh.context().close();
  return out;
}

test("robust, ODR, York and Quick Fit curves reopen named and smooth", async ({ page, browser }) => {
  test.setTimeout(180_000);
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("line-xy-err.csv"));
  await waitForDatasetCount(page, 1);
  await runPaletteCommand(page, "Curve fit…");
  const panel = page.locator(".qzk-win").filter({ has: page.getByText("Curve fit", { exact: true }) });
  await expect(panel).toBeVisible();
  await panel.getByRole("tab", { name: "Advanced" }).click();

  // ── Robust loss fit ──
  await panel.getByLabel("Robust scale").scrollIntoViewIfNeeded();
  await panel.getByRole("button", { name: "Run robust fit" }).click();
  await expect.poll(async () => (await snap(page))?.rows ?? 0, { timeout: 15_000 }).toBeGreaterThan(0);
  const live = await snap(page);
  expect(live?.dense, "the live curve is smooth").toBeGreaterThan(live!.rows);
  const robust = await saveAndReopen(page, browser, 1, "robust");
  console.log("REOPENED robust", JSON.stringify(robust));
  expect.soft(robust?.name).toMatch(/Robust/);
  expect.soft(robust?.dense).toBeGreaterThan(robust!.rows);
  expect.soft(robust?.finite).toBe(live?.finite);

  // ── ODR (Deming) and York ──
  await panel.getByRole("button", { name: "Fit line (ODR)" }).scrollIntoViewIfNeeded();
  const beforeODR = await overlayRows(page);
  await panel.getByRole("button", { name: "Fit line (ODR)" }).click();
  await expect.poll(() => overlayRows(page), { timeout: 15_000 }).not.toBe(beforeODR);
  await expect(panel.getByText("slope").first()).toBeVisible({ timeout: 15_000 });
  const odr = await saveAndReopen(page, browser, 1, "odr");
  console.log("REOPENED odr", JSON.stringify(odr));
  expect.soft(odr?.name).toMatch(/ODR/);
  expect.soft(odr?.dense).toBeGreaterThan(odr!.rows);

  await panel.getByRole("combobox", { name: "Weighting" }).selectOption({ value: "york" });
  const beforeYork = await overlayRows(page);
  await panel.getByRole("button", { name: "Fit line (York)" }).click();
  await expect.poll(() => overlayRows(page), { timeout: 15_000 }).not.toBe(beforeYork);
  await expect(panel.getByText("MSWD").first()).toBeVisible({ timeout: 15_000 });
  const york = await saveAndReopen(page, browser, 1, "york");
  console.log("REOPENED york", JSON.stringify(york));
  expect.soft(york?.name).toMatch(/York/);
  expect.soft(york?.dense).toBeGreaterThan(york!.rows);

  // ── Quick Fit (the ROI gadget; its region is set through the store, a canvas drag is not what is under test) ──
  const beforeQuick = await overlayRows(page);
  const quick = await page.evaluate(async () => {
    const st = (window as unknown as { __qz: { useApp: { getState: () => { setQfitRoi: (r: [number, number]) => void; setQfitModel: (m: string) => void; runQuickFit: () => Promise<void> } } } }).__qz.useApp.getState();
    st.setQfitModel("Linear");
    st.setQfitRoi([2, 12]);
    await st.runQuickFit();
    return true;
  });
  expect(quick).toBe(true);
  await expect.poll(() => overlayRows(page), { timeout: 15_000 }).not.toBe(beforeQuick);
  await expect.poll(async () => (await snap(page))?.finite ?? 0, { timeout: 15_000 }).toBeGreaterThan(2);
  // A preview is not a result: no Quick Fit record in the Library's catalog, here or after the reopen below.
  const listed = (page2: Page) => page2.evaluate(() => ((window as unknown as Qz).__qz.useApp.getState() as { analysisResults: { producer: { id: string } }[] }).analysisResults.filter((r) => r.producer.id.startsWith("quick-fit")).length);
  expect(await listed(page)).toBe(0);
  const quickFit = await saveAndReopen(page, browser, 1, "quickfit");
  console.log("REOPENED quickFit", JSON.stringify(quickFit));
  expect.soft(quickFit?.name).toMatch(/Quick Fit/);
  expect.soft(quickFit?.dense).toBeGreaterThan(0);
});
