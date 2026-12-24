// A results table beside the plot, through the real product path (lib/tableBeside): a Curve fit on dense data ->
// "Add results table to graph" -> the plot narrows and the table stands right of it -> the autosave restore and a saved
// .dwk opened in a fresh browser give the same room, and the file holds no new key -> a table dragged onto the plot
// stays where the user put it after a save and a reopen.

import { readFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { chooseFiles } from "../utils/fileChooser";
import { fixturePath } from "../utils/fixtures";
import { classicLayout, gotoApp, restoreLastSession, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

test.beforeEach(async ({ page }) => {
  await classicLayout(page);
});

type Qz = { __qz: { useApp: { getState: () => { layers: Record<string, unknown>[] } } } };
interface Look { room: string; layer: Record<string, unknown> | null; table: { left: number; right: number } | null; frameRight: number }

const look = (page: Page): Promise<Look> =>
  page.evaluate(() => {
    const layers = (window as unknown as Qz).__qz.useApp.getState().layers;
    const stage = document.querySelector(".qzk-stage");
    const t = document.querySelector("[data-layer-kind=table]")?.getBoundingClientRect();
    const f = document.querySelector(".u-over")?.getBoundingClientRect();
    return {
      room: (stage as HTMLElement | null)?.style.getPropertyValue("--qz-table-room") ?? "",
      layer: layers.find((l) => l.kind === "table") ?? null,
      table: t ? { left: t.left, right: t.right } : null,
      frameRight: f?.right ?? 0,
    };
  });

/** Every table layer object in a saved document, wherever it sits. */
function tablesIn(node: unknown, out: Record<string, unknown>[] = []): Record<string, unknown>[] {
  if (Array.isArray(node)) node.forEach((n) => tablesIn(n, out));
  else if (node && typeof node === "object") {
    const o = node as Record<string, unknown>;
    if (o.kind === "table" && Array.isArray(o.rows)) out.push(o);
    Object.values(o).forEach((v) => tablesIn(v, out));
  }
  return out;
}

/** Whether the newest autosave holds a table layer that is app-placed (`auto`) or the user's (no `auto`). */
const autosaveHas = (page: Page, mode: "auto" | "user"): Promise<boolean> =>
  page.evaluate(
    (m) => new Promise<boolean>((resolve) => {
      const req = indexedDB.open("qz.autosave", 1);
      req.onerror = () => resolve(false);
      req.onsuccess = () => {
        const get = req.result.transaction("generations", "readonly").objectStore("generations").getAll();
        get.onsuccess = () => {
          req.result.close();
          const gens = (get.result as { at: number; text: string }[]).sort((a, b) => b.at - a.at);
          const found: Record<string, unknown>[] = [];
          const walk = (n: unknown): void => {
            if (Array.isArray(n)) n.forEach(walk);
            else if (n && typeof n === "object") {
              const o = n as Record<string, unknown>;
              if (o.kind === "table" && Array.isArray(o.rows)) found.push(o);
              Object.values(o).forEach(walk);
            }
          };
          if (gens[0]) walk(JSON.parse(gens[0].text));
          resolve(found.some((t) => (m === "auto" ? t.auto === true : t.auto === undefined)));
        };
        get.onerror = () => resolve(false);
      };
    }),
    mode,
  );

/** The room is given before the plot has refitted into it: wait until the table and the plot's frame stand as they should. */
const tableOffFrame = (page: Page): Promise<void> =>
  expect.poll(async () => { const l = await look(page); return l.table !== null && l.table.left > l.frameRight; }, { timeout: 15_000 }).toBe(true);

async function saveDwk(page: Page): Promise<string> {
  await page.locator(".qzk-menubar").getByText("File", { exact: true }).click();
  const [saved] = await Promise.all([page.waitForEvent("download"), page.getByText("Save workspace as…", { exact: true }).click()]);
  return (await saved.path())!;
}

test("a results table beside the plot survives autosave, a saved .dwk and a drag onto the plot", async ({ page, browser }) => {
  test.setTimeout(90_000); // three app loads and two saves: ~28 s on a loaded box, too near the 30 s default
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("dense-scatter.csv"));
  await waitForDatasetCount(page, 1);

  // ── A Curve fit on dense data, then its results table ──
  await runPaletteCommand(page, "Curve fit…");
  const panel = page.locator(".qzk-win").filter({ has: page.getByText("Curve fit", { exact: true }) });
  await panel.getByRole("combobox", { name: "Model", exact: true }).selectOption({ value: "Linear" });
  await panel.getByRole("button", { name: "Fit", exact: true }).click();
  await expect(panel.getByRole("cell", { name: "reduced χ²", exact: true })).toBeVisible({ timeout: 15_000 });
  await panel.getByText("Results table on graph", { exact: true }).click();
  await panel.getByRole("button", { name: "Add results table to graph" }).click();

  // ── Beside the plot: the plot gave up the room and the table stands right of its frame ──
  await expect.poll(async () => (await look(page)).room).not.toBe("");
  await tableOffFrame(page);
  const before = await look(page);
  expect(before.layer?.auto).toBe(true);
  expect(before.table!.left).toBeGreaterThan(before.frameRight);
  const savedKeys = Object.keys(before.layer!).sort();

  // ── Autosave restore: the same room ──
  await expect.poll(() => autosaveHas(page, "auto"), { timeout: 15_000 }).toBe(true);
  await page.reload();
  await restoreLastSession(page);
  await waitForDatasetCount(page, 1);
  await expect.poll(async () => (await look(page)).room, { timeout: 15_000 }).toBe(before.room);
  await tableOffFrame(page);
  const restored = await look(page);
  expect(restored.table!.left).toBeGreaterThan(restored.frameRight);

  // ── The saved .dwk holds the same keys (nothing new for "beside") and opens beside the plot ──
  const dwk = await saveDwk(page);
  const doc = JSON.parse(readFileSync(dwk, "utf8")) as unknown;
  const [saved] = tablesIn(doc);
  expect(Object.keys(saved!).sort()).toEqual(savedKeys);
  expect(JSON.stringify(doc)).not.toMatch(/beside/i);
  const fresh = await (await browser.newContext()).newPage();
  await classicLayout(fresh);
  await gotoApp(fresh);
  await fresh.locator(".qzk-menubar").getByText("File", { exact: true }).click();
  await chooseFiles(fresh, () => fresh.getByRole("menuitem", { name: "Open workspace (.dwk)…", exact: true }).click(), dwk);
  await waitForDatasetCount(fresh, 1);
  await expect.poll(async () => (await look(fresh)).room, { timeout: 15_000 }).toBe(before.room);
  await fresh.context().close();

  // ── Drag it onto the plot: the user's from then on, the plot has its width back ──
  const box = page.locator("[data-layer-kind=table]");
  const b = (await box.boundingBox())!;
  const frame = (await page.locator(".u-over").boundingBox())!;
  await page.mouse.move(b.x + b.width / 2, b.y + 10);
  await page.mouse.down();
  await page.mouse.move(frame.x + frame.width * 0.3, frame.y + frame.height * 0.4, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await look(page)).room).toBe("");
  // ...and wait for the frame to have taken that width back
  await expect.poll(async () => { const l = await look(page); return l.table !== null && l.table.right <= l.frameRight + 1; }).toBe(true);
  const dragged = await look(page);
  expect(dragged.layer?.auto).toBeUndefined();
  const at = dragged.layer!.at;
  expect(dragged.table!.right).toBeLessThanOrEqual(dragged.frameRight + 1);

  // ── Save and reopen: it stays where the user put it ──
  await expect.poll(() => autosaveHas(page, "user"), { timeout: 15_000 }).toBe(true);
  await page.reload();
  await restoreLastSession(page);
  await waitForDatasetCount(page, 1);
  await expect.poll(async () => (await look(page)).layer?.at, { timeout: 15_000 }).toEqual(at);
  const again = await look(page);
  expect(again.room).toBe("");
  expect(again.layer?.auto).toBeUndefined();
  const dwk2 = await saveDwk(page);
  expect(tablesIn(JSON.parse(readFileSync(dwk2, "utf8")))[0]).toMatchObject({ at, header: true });
  expect(tablesIn(JSON.parse(readFileSync(dwk2, "utf8")))[0]!.auto).toBeUndefined();
});
