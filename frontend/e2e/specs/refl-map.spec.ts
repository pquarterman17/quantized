// Detector map to reflectivity, end to end against the real backend: open a
// simulated low-angle map from the Library, drag a band edge, apply the angle
// offset, save, and fit the same numbers in Reflectometry; a dead channel on the
// beam says "Do not use"; a wide-angle map is not offered. The maps are
// synthetic (tools/make_refl_map_fixtures.py).

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";
import { selectTab } from "../utils/reflWs";

type Ds = { name: string; notes?: string; tags?: string[]; errorRoles?: unknown[]; data: { time: number[]; labels: string[]; values: number[][]; metadata: Record<string, unknown> } };
type Store = { __qz: { useApp: { getState: () => { datasets: Ds[]; undo: () => void } } } };

const ITEM = "Detector map to reflectivity…";
const datasets = (page: Page): Promise<Ds[]> => page.evaluate(() => (window as unknown as Store).__qz.useApp.getState().datasets.map((d) => ({ name: d.name, notes: d.notes, tags: d.tags, errorRoles: d.errorRoles, data: d.name.endsWith(".xrdml") ? { time: [], labels: [], values: [], metadata: {} } : d.data })));

async function load(page: Page, name: string): Promise<void> {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath(`refl-map/${name}.xrdml`), "application/xml");
  await waitForDatasetCount(page, 1);
}

async function openFromLibrary(page: Page) {
  await page.locator("[data-ds-id]").first().click({ button: "right" });
  await page.getByRole("menuitem", { name: "Open", exact: false }).first().hover();
  await page.getByRole("menuitem", { name: ITEM, exact: true }).click();
  return page.getByRole("dialog", { name: "Detector map to reflectivity" });
}

const reply = (page: Page) => page.waitForResponse((r) => r.url().includes("/api/refl-map/extract") && r.request().postDataJSON().quick === false);

test("drag the band, apply the offset, save, and Reflectometry holds the same numbers", async ({ page }) => {
  test.setTimeout(120_000);
  await load(page, "map_good");
  const sent: { handle: boolean }[] = [];
  page.on("request", (r) => {
    if (r.url().includes("/api/refl-map/extract")) sent.push({ handle: !!r.postDataJSON().dataset_handle });
  });
  const win = await openFromLibrary(page);
  await expect(win.getByTestId("refl-map-verdict")).toContainText("Looks right", { timeout: 30_000 });
  expect(sent[0].handle, "the import's handle is used: the map is not uploaded again").toBe(true);

  // Drag the right band edge outwards: the number follows, and the curve is asked for with the new band.
  const view = win.getByTestId("refl-map-view");
  const before = await win.getByTestId("refl-map-numbers").textContent();
  const edge = view.locator('[data-edge="half"]').last();
  const box = (await edge.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  const next = reply(page);
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 30, y, { steps: 6 });
  await expect(win.getByTestId("refl-map-numbers")).not.toHaveText(before!);
  await page.mouse.up();
  const band = await win.getByRole("textbox", { name: "Band ±" }).inputValue();
  expect(Number(band)).toBeGreaterThan(0.06);
  expect((await next).request().postDataJSON().options.bandHalfWidth).toBeCloseTo(Number(band), 3);

  const applied = reply(page);
  await win.getByRole("checkbox", { name: "Apply" }).check();
  const res = await applied;
  const got = (await res.json()) as { curve: { time: number[]; values: number[][] } };
  await expect(win.getByRole("button", { name: "Save and open in Reflectometry" })).toBeEnabled({ timeout: 30_000 });
  await win.getByRole("button", { name: "Save and open in Reflectometry" }).click();
  await expect(page.getByTestId("ws-r-plot")).toBeVisible({ timeout: 30_000 });
  await expect(win).toHaveCount(0);
  const all = await datasets(page);
  const out = all.at(-1)!;
  expect(out.name).toBe("map_good reflectivity");
  expect(out.data.labels).toEqual(["R", "dR", "dQ", "Theta"]);
  expect(out.data.time).toEqual(got.curve.time);
  expect(out.data.values).toEqual(got.curve.values);
  expect(out.errorRoles).toHaveLength(2);
  expect((out.data.metadata.refl_map as { form: { band: string; applyOffset: boolean } }).form).toMatchObject({ band, applyOffset: true });
  await expect(page.getByRole("region", { name: "map_good reflectivity" }).first()).toBeAttached();

  // One Undo step removes the curve.
  await page.evaluate(() => (window as unknown as Store).__qz.useApp.getState().undo());
  await waitForDatasetCount(page, 1);
});

test("a dead channel on the beam says Do not use, and a saved curve keeps the mark; Open in restores it", async ({ page }) => {
  test.setTimeout(120_000);
  await load(page, "map_dead");
  const win = await openFromLibrary(page);
  const verdict = win.getByTestId("refl-map-verdict");
  await expect(verdict).toContainText("Do not use", { timeout: 30_000 });
  await verdict.click();
  await expect(win.getByRole("list", { name: "Checks" })).toContainText("A bad channel sits on the beam");
  await win.getByRole("button", { name: "Save curve" }).click();
  await waitForDatasetCount(page, 2);
  const out = (await datasets(page)).at(-1)!;
  expect(out.name).toBe("map_dead reflectivity (do not use)");
  expect(out.tags).toEqual(["do not use"]);
  expect(out.notes).toContain("A bad channel sits on the beam");
  await win.getByRole("button", { name: "Close", exact: false }).first().click();
  await expect(win).toHaveCount(0);

  // "Open in" on the saved curve brings back its map and settings.
  await page.locator(".qzk-library").getByText("Detector map to reflectivity", { exact: true }).click({ button: "right" });
  await page.getByRole("menuitem", { name: /Open in Detector map to reflectivity/ }).click();
  await expect(win).toBeVisible();
  await expect(win.getByTestId("refl-map-verdict")).toContainText("Do not use", { timeout: 30_000 });
});

test("a wide-angle map is not offered", async ({ page }) => {
  await load(page, "map_wide");
  await page.locator("[data-ds-id]").first().click({ button: "right" });
  await page.getByRole("menuitem", { name: "Open", exact: false }).first().hover();
  await expect(page.getByRole("menuitem", { name: /worksheet/i }).first()).toBeVisible();
  await expect(page.getByRole("menuitem", { name: ITEM, exact: true })).toHaveCount(0);
});

test("the Data menu and Reflectometry's Data tab open it, and a deleted map says so", async ({ page }) => {
  await load(page, "map_good");
  const win = page.getByRole("dialog", { name: "Detector map to reflectivity" });
  await runPaletteCommand(page, "Detector map to reflectivity…");
  await expect(win.getByTestId("refl-map-verdict")).toContainText("Looks right", { timeout: 30_000 });
  await win.getByRole("button", { name: "Save and open in Combine scans" }).click();
  await expect(page.getByRole("dialog", { name: /Combine scans|Dataset/ }).first()).toBeVisible({ timeout: 30_000 });
  await waitForDatasetCount(page, 2);
  await page.keyboard.press("Escape");

  await runPaletteCommand(page, "Reflectometry workspace…");
  await selectTab(page, "Data");
  await page.getByRole("button", { name: "Detector map to reflectivity…" }).click();
  await expect(win).toBeVisible();
  await page.evaluate(() => {
    const app = (window as unknown as { __qz: { useApp: { getState: () => { datasets: { id: string }[]; removeDataset: (id: string) => void } } } }).__qz.useApp.getState();
    app.removeDataset(app.datasets[0].id);
  });
  await expect(win).toContainText("The map is no longer in the Library.");
});
