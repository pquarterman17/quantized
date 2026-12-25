// Figure Page at open: the plot in front is panel (a) (filled when the window mounts, so no click can come first), and two
// source clicks that land in the same task (before React re-renders) take two slots in click order. Real Chromium: the two
// click() calls below run back to back with no microtask checkpoint between them, the fastest a click can race.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

test.beforeEach(async ({ page }) => {
  await classicLayout(page);
});

const slotNames = (page: Page) => page.evaluate(() => {
  const s = (window as unknown as { __qz: { useApp: { getState(): { pageSession: { slots: { source: { name: string } | null }[] } | null } } } }).__qz.useApp.getState();
  return s.pageSession?.slots.map((x) => x.source?.name ?? null) ?? [];
});

test("the graph in front is (a); two clicks in one task fill two slots in click order", async ({ page }) => {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("dense-scatter.csv"));
  await waitForDatasetCount(page, 1);
  await runPaletteCommand(page, "New Graph Window");
  await runPaletteCommand(page, "New Graph Window");
  await runPaletteCommand(page, "Multi-panel figure");
  const win = page.locator(".qzk-win").filter({ has: page.getByText(/^Multi-panel figure/) });
  await expect(win).toBeVisible();
  const sources = win.locator('[title="Drag onto a slot, or click to assign"]');
  await expect(sources.first()).toBeVisible();
  const open = await slotNames(page);
  expect(open[0], "the graph in front fills panel (a) at once").not.toBeNull();
  expect(open[1]).toBeNull();

  // a source tile reads "<glyph> name"; a panel records the name
  const others = await sources.evaluateAll((els, first) => els.map((e) => (e.textContent ?? "").replace(/^[^A-Za-z0-9]+/, "").trim()).filter((t) => t !== first), open[0]);
  expect(others.length).toBeGreaterThanOrEqual(2);
  await sources.evaluateAll((els, names) => {
    const pick = (n: string) => els.find((e) => (e.textContent ?? "").replace(/^[^A-Za-z0-9]+/, "").trim() === n) as HTMLElement;
    for (const n of names) pick(n).click(); // same task: no re-render between the two clicks
  }, others.slice(0, 2));
  await expect.poll(async () => (await slotNames(page)).filter(Boolean).length).toBe(3);
  const after = await slotNames(page);
  expect(after[0]).toBe(open[0]);
  expect(after.slice(1, 3), "click order").toEqual(others.slice(0, 2));
});
