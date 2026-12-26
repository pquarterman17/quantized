// A point excluded on the worksheet must not reach a derivative unasked: Signal processing starts with excluded rows left
// out, and "Use excluded/filtered rows" puts them back. Checked on the numbers of the created worksheet.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";
import { writeFileSync } from "node:fs";

interface Sheet { id: string; data: { time: number[]; values: number[][] } }
type Store = { getState: () => { activeId: string | null; datasets: Sheet[]; setActive: (id: string) => void; setRowsExcluded: (id: string, rows: number[]) => void } };

const last = (page: Page) => page.evaluate(() => {
  const d = (window as unknown as { __qz: { useApp: Store } }).__qz.useApp.getState().datasets.at(-1)!;
  return { x: d.data.time, y: d.data.values.map((r) => r[0]!) };
});

test("the derivative leaves an excluded spike out, and reads it only when asked", async ({ page }) => {
  // y = 3x with a spike of 500 at row 20: dY/dX is 3 wherever the spike is not read.
  const csv = test.info().outputPath("line-with-spike.csv");
  writeFileSync(csv, ["x,y", ...Array.from({ length: 41 }, (_v, i) => `${i * 0.5},${i === 20 ? 500 : i * 1.5}`)].join("\n"));
  await classicLayout(page);
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), csv);
  await waitForDatasetCount(page, 1);
  const sourceId = await page.evaluate(() => {
    const s = (window as unknown as { __qz: { useApp: Store } }).__qz.useApp.getState();
    s.setRowsExcluded(s.activeId!, [20]);
    return s.activeId!;
  });

  const derive = async (useAll: boolean, count: number) => {
    await runPaletteCommand(page, "Signal processing…");
    const create = page.getByRole("button", { name: "Create worksheet" });
    await page.getByRole("combobox", { name: "Operation", exact: true }).selectOption("derivative-first");
    const box = page.getByRole("checkbox", { name: "Use excluded/filtered rows" });
    await expect(box).not.toBeChecked();
    if (useAll) await box.click();
    await expect(create).toBeEnabled();
    await page.screenshot({ path: test.info().outputPath(useAll ? "with-spike.png" : "default.png") });
    await create.click();
    await waitForDatasetCount(page, count);
    // The new worksheet is in the Library BEFORE Create has finished: the tool then records the result, makes the
    // worksheet active and closes. Only the closed window says that is over (the button is renamed while busy);
    // a step taken sooner is undone by it.
    await expect(page.locator(".qz-signal-workbench")).toHaveCount(0);
    return last(page);
  };

  const kept = await derive(false, 2);
  expect(kept.x).toHaveLength(40);
  for (const v of kept.y) expect(v).toBeCloseTo(3, 9);

  await page.evaluate((id) => (window as unknown as { __qz: { useApp: Store } }).__qz.useApp.getState().setActive(id), sourceId);
  const all = await derive(true, 3);
  expect(all.x).toHaveLength(41);
  expect(Math.max(...all.y.map(Math.abs))).toBeGreaterThan(400);
});
