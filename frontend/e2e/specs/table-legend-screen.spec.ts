// A results table never covers the legend on screen (lib/tableLegendFit; the export's counterpart is calc/figure_table_legend.py,
// same order and constants): at 2, 3.5 and 6 in with 2 and 9 curves the measured table and legend boxes never overlap, the
// legend is shrunk or moved only as derived state (nothing saved), and it returns to normal when the room is back.

import { writeFileSync } from "node:fs";

import { expect, test } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { apart, fitAndAddTable, look, sizeStage, type Look } from "../utils/stageLayout";

test.beforeEach(async ({ page }) => {
  await classicLayout(page);
});

const COVERS = "covers part of the legend"; // the message the table gives when it must cover the legend (tests/fixtures/wire/table_legend_rule.json)
/** The cases allowed to meet, by name `curves/inches/legend`: no size of the table and no narrowing of the plot leaves a clear place
 *  next to a legend the user fixed. Each must show the message. Everything else must be clear. */
const MAY_MEET = new Set<string>(
  ["2/2/ne", "2/2/nw", "2/2/se", "2/2/sw", "9/2/ne", "9/2/nw", "9/2/se", "9/2/sw"], // 2 in: a 154 x 108 px frame holds neither the table at 0.8 text beside a fixed legend nor a plot at 40 % beside it
);

const LEGENDS = ["auto", "ne", "nw", "se", "sw"] as const; // an app-placed legend, and a user-placed one in each corner

for (const [fixture, curves] of [["two-curves.csv", 2], ["nine-curves.csv", 9]] as const) {
  test(`the table and the legend never intersect on screen: ${curves} curves, app- and user-placed legends, 2, 3.5 and 6 in`, async ({ page }) => {
    test.setTimeout(240_000);
    await gotoApp(page);
    await dropFileOnto(page, page.locator(".qzk-library"), fixturePath(fixture));
    await waitForDatasetCount(page, 1);
    await fitAndAddTable(page);
    await page.getByRole("button", { name: "Close Curve fit" }).click();

    const report: Record<string, Look & { intersects: boolean }> = {};
    for (const legend of LEGENDS) {
      await page.evaluate((pos) => (window as unknown as { __qz: { useApp: { setState: (p: object) => void } } }).__qz.useApp.setState({ legendPos: pos }), legend);
      for (const inches of [6, 3.5, 2]) {
        await page.evaluate(() => (window as unknown as { __qz: { useApp: { getState: () => { setStatus: (s: string) => void } } } }).__qz.useApp.getState().setStatus("-"));
        await sizeStage(page, inches);
        const l = await look(page);
        const name = `${curves}/${inches}/${legend}`;
        expect(l.table, `${name}: the table shows`).not.toBeNull();
        expect(l.legend, `${name}: the legend shows`).not.toBeNull();
        const intersects = !apart(l.table!, l.legend!);
        report[name] = { ...l, intersects };
        if (MAY_MEET.has(name)) {
          expect(intersects, `${name} is listed as allowed to meet: it must actually meet, else delist it`).toBe(true);
          await expect(page.locator(".qzk-statusbar")).toContainText(COVERS);
        } else {
          expect(intersects, `${name}: table ${JSON.stringify(l.table)} legend ${JSON.stringify(l.legend)}`).toBe(false);
        }
        await page.locator(".qzk-stage").screenshot({ path: test.info().outputPath(`u10r4-${curves}curves-${legend}-${inches}in.png`) });
      }
    }

    // Nothing the fit did is saved, and it all goes when the room is back.
    const saved = await page.evaluate(() => JSON.stringify((window as unknown as { __qz: { useApp: { getState: () => { layers: unknown[] } } } }).__qz.useApp.getState().layers));
    expect(saved).not.toMatch(/lg-k|lgCols|lgPin|--qz-table-k/);
    await page.evaluate(() => (window as unknown as { __qz: { useApp: { setState: (p: object) => void } } }).__qz.useApp.setState({ legendPos: "auto" }));
    await sizeStage(page, null);
    const back = await look(page);
    expect(back.attrs.k, "no legend shrink once the room is back").toBeUndefined();
    expect(back.attrs.cols).toBeUndefined();
    expect(back.attrs.pin).toBeUndefined();
    expect(back.textK === "" || back.textK === "1").toBe(true);
    writeFileSync(test.info().outputPath(`u10r4-${curves}curves.json`), JSON.stringify(report, null, 1));
  });
}
