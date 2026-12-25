// The plot layout settles and stays settled: a stage of a given size always gives the same frame, table and legend, from whichever size it
// is reached, and once it is quiet nothing moves and the plot is not rebuilt. It guards the loop where a compact outside legend widened the
// frame, the full legend narrowed it again and the plot was rebuilt for ever (nine-curves.csv, stage about 354 x 308 under load;
// lib/legendAutoPlace.settle.test.ts is the dense sweep of the same decision). The browser sweep is small enough for CI; the throttled
// pass (CDP CPU x4) is where the loop showed first.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { boxes, fitAndAddTable, look, plotKept, setStage, stampPlot, waitStable } from "../utils/stageLayout";

test.beforeEach(async ({ page }) => {
  await classicLayout(page);
});

const WIDTHS = [320, 336, 352, 360, 368, 376, 392, 424, 520]; // 348-372 is where the loop was
const HEIGHTS = [268, 308];
const LEGENDS = ["auto", "ne"] as const;
const WATCH_MS = 1500;

async function open(page: Page, fixture: string): Promise<void> {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath(fixture));
  await waitForDatasetCount(page, 1);
  await fitAndAddTable(page);
  await page.getByRole("button", { name: "Close Curve fit" }).click();
}

const legendAt = (page: Page, pos: string) =>
  page.evaluate((p) => (window as unknown as { __qz: { useApp: { setState: (o: object) => void } } }).__qz.useApp.setState({ legendPos: p }), pos);

/** After the layout is quiet: the same boxes for WATCH_MS, and the same plot (not rebuilt). */
async function stayQuiet(page: Page, what: string): Promise<void> {
  await stampPlot(page);
  const first = boxes(await look(page));
  const t0 = Date.now();
  while (Date.now() - t0 < WATCH_MS) {
    await page.waitForTimeout(100);
    expect(boxes(await look(page)), `${what}: the layout changed after it went quiet`).toBe(first);
  }
  expect(await plotKept(page), `${what}: the graph was rebuilt after the layout went quiet`).toBe(true);
}

for (const [fixture, curves] of [["nine-curves.csv", 9], ["two-curves.csv", 2]] as const) {
  test(`${curves} curves: every stage size settles and stays settled, auto and user-placed legend`, async ({ page }) => {
    test.setTimeout(300_000);
    await open(page, fixture);
    for (const legend of LEGENDS) {
      await legendAt(page, legend);
      for (const h of HEIGHTS) {
        for (const w of WIDTHS) {
          await setStage(page, w, h);
          await waitStable(page, `${curves} curves, ${legend}, ${w}x${h}`);
          await stayQuiet(page, `${curves} curves, ${legend}, ${w}x${h}`);
        }
      }
    }
  });
}

test("a stage size gives the same layout from a larger and from a smaller size", async ({ page }) => {
  test.setTimeout(240_000);
  await open(page, "nine-curves.csv");
  for (const legend of LEGENDS) {
    await legendAt(page, legend);
    for (const w of [336, 360, 384]) {
      const reach = async (from: number): Promise<string> => {
        await setStage(page, from, 308);
        await waitStable(page, `${legend}: ${from}`);
        await setStage(page, w, 308);
        return boxes(await waitStable(page, `${legend}: ${from} -> ${w}`));
      };
      const direct = await reach(w); // from where it already is
      expect(await reach(w + 90), `${legend}, ${w}: from larger`).toBe(direct);
      expect(await reach(w - 90), `${legend}, ${w}: from smaller`).toBe(direct);
    }
  }
});

test("under CPU throttling x4 the layout still settles and stays settled", async ({ page }) => {
  test.setTimeout(300_000);
  await open(page, "nine-curves.csv");
  await legendAt(page, "auto");
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  for (const [w, h] of [[354, 308], [360, 268], [371, 268], [348, 268]]) {
    await setStage(page, w, h);
    await waitStable(page, `x4 ${w}x${h}`, { timeoutMs: 20_000 });
    await stayQuiet(page, `x4 ${w}x${h}`);
  }
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
});
