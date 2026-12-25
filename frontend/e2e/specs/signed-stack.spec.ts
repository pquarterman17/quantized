// A bar stack of mixed signs keeps its negatives apart from its positives (Origin's, Excel's and matplotlib's diverging stack), through a
// real browser against the real backend: the Plot type gallery makes the stack (upright and sideways) with `stackSigned`, the export request
// asks for it (`stack_signed`), and the real route draws it. With QZ_SHOTS_DIR set it writes the screen and export pictures there.
// Rule + fixture: `lib/uplotStack.ts`, `calc/figure_bars.py`, `tests/fixtures/wire/bar_signed_stack.json`. Not `@core`.

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { exportFromView } from "../utils/exportView";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

type Qz = { __qz: { useApp: { getState: () => { seriesStyles: Record<number, Record<string, unknown>> } } } };

async function stacked(page: Page, type: "Stacked column per X row" | "Horizontal stacked bar"): Promise<void> {
  await runPaletteCommand(page, "Change plot type…");
  await page.getByRole("button", { name: type, exact: true }).click();
  await page.keyboard.press("Escape");
}

for (const [type, slug, horizontal] of [
  ["Stacked column per X row", "vertical", false],
  ["Horizontal stacked bar", "sideways", true],
] as const) {
  test(`a mixed-sign ${slug} stack keeps its negatives apart on screen and in the export`, async ({ page }) => {
    await gotoApp(page);
    await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("signed-stack.csv"));
    await waitForDatasetCount(page, 1);
    await stacked(page, type);

    const styles = await page.evaluate(() => Object.values((window as unknown as Qz).__qz.useApp.getState().seriesStyles));
    expect(styles.length).toBeGreaterThanOrEqual(3);
    for (const s of styles.slice(0, 3)) expect(s).toMatchObject({ bars: horizontal ? "horizontal" : true, stack: true, stackSigned: true });

    const shots = process.env.QZ_SHOTS_DIR;
    if (shots) {
      mkdirSync(shots, { recursive: true });
      await page.waitForTimeout(800); // the canvas settles after the draw
      await page.locator("canvas").first().screenshot({ path: path.join(shots, `signed-stack-${slug}-screen.png`) });
    }

    const { body, bytes } = await exportFromView<{ series_styles?: Record<string, unknown>[] }>(page, "png");
    const wired = (body.series_styles ?? []).filter((s) => s?.stack === true);
    expect(wired.length).toBeGreaterThanOrEqual(3);
    for (const s of wired) expect(s.stack_signed).toBe(true);
    expect(bytes.subarray(0, 4).toString("hex")).toBe("89504e47");
    if (shots) writeFileSync(path.join(shots, `signed-stack-${slug}-export.png`), bytes);
  });
}
