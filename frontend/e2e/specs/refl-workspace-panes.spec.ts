// The reflectometry workspace keeps its plots on screen: R(Q), the residual strip and the SLD profile stay fully inside
// the viewport, and do not move, while the left side is scrolled to its end, after a fit, and with a mixture on. Checked in
// both layouts at 1440x900 (two panes side by side), and in the one-column classic layout at 1100x760 (the R(Q) plot is
// sticky at the top while the page scrolls). Also: a repeated resize never grows a plot.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

type Box = { x: number; y: number; width: number; height: number };
const PLOTS = ["ws-r-plot", "ws-residual-plot", "ws-sld-plot"] as const;

async function open(page: Page): Promise<void> {
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("xrr-film.refl"), "text/plain");
  await waitForDatasetCount(page, 1);
  await runPaletteCommand(page, "Reflectometry workspace…");
  await expect(page.getByTestId("ws-r-plot")).toBeVisible();
}

async function boxes(page: Page, ids: readonly string[] = PLOTS): Promise<Record<string, Box>> {
  const out: Record<string, Box> = {};
  for (const id of ids) {
    const b = await page.getByTestId(id).boundingBox();
    expect(b, `${id} is on the page`).not.toBeNull();
    out[id] = b!;
  }
  return out;
}

function inside(page: Page, b: Box): boolean {
  const v = page.viewportSize()!;
  return b.x >= 0 && b.y >= 0 && b.x + b.width <= v.width + 0.5 && b.y + b.height <= v.height + 0.5 && b.width > 50 && b.height > 60;
}

async function allInView(page: Page, ids: readonly string[] = PLOTS): Promise<Record<string, Box>> {
  const b = await boxes(page, ids);
  for (const id of ids) expect(inside(page, b[id]), `${id} ${JSON.stringify(b[id])} is inside the viewport`).toBe(true);
  return b;
}

async function scrollLeftToEnd(page: Page): Promise<void> {
  await page.evaluate(() => {
    for (const el of Array.from(document.querySelectorAll<HTMLElement>(".qzk-wsw-left, .qzk-wsw-results, .qzk-wsw-main"))) el.scrollTop = el.scrollHeight;
  });
  await page.waitForTimeout(300);
}

async function fit(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Run fit", exact: true }).click();
  await expect(page.getByTestId("ws-status-chip")).toHaveAttribute("data-state", /good|poor|not-converged/, { timeout: 90_000 });
  await page.waitForTimeout(400);
}

const same = (a: Record<string, Box>, b: Record<string, Box>, ids: readonly string[] = PLOTS): void => {
  for (const id of ids) for (const k of ["x", "y", "width", "height"] as const) expect(Math.abs(a[id][k] - b[id][k]), `${id}.${k} moved`).toBeLessThanOrEqual(1);
};

for (const layout of ["classic", "windows"] as const) {
  test.describe(`Reflectometry workspace panes (${layout} layout, 1440x900)`, () => {
    test.setTimeout(180_000);
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      if (layout === "classic") await classicLayout(page);
      await gotoApp(page);
      await open(page);
    });

    test("the plots stay put while the left side scrolls, after a fit and with a mixture", async ({ page }) => {
      // Before a fit there is no residual strip yet.
      const before = await allInView(page, ["ws-r-plot", "ws-sld-plot"]);
      await scrollLeftToEnd(page);
      same(before, await allInView(page, ["ws-r-plot", "ws-sld-plot"]), ["ws-r-plot", "ws-sld-plot"]);

      await fit(page);
      const start = await allInView(page);
      const fitted = start;
      await scrollLeftToEnd(page);
      same(fitted, await allInView(page));
      // Run fit and the status chip are in the header, in view whatever the panes are scrolled to.
      await expect(page.getByRole("button", { name: "Run fit", exact: true })).toBeInViewport();
      await expect(page.getByTestId("ws-status-chip")).toBeInViewport();

      await page.getByLabel("second stack starts as").selectOption("copy");
      await page.getByRole("checkbox", { name: /Mixture of two stacks/ }).check();
      await expect(page.getByLabel("Second stack layers", { exact: true })).toBeVisible();
      await scrollLeftToEnd(page);
      same(start, await allInView(page));
      await fit(page);
      await scrollLeftToEnd(page);
      same(start, await allInView(page));
      // Results rows name layers like the constraints editor, with the raw name as the tooltip.
      const second = page.getByRole("table", { name: /parameters Second stack/ });
      await expect(second).toContainText("Silicon");
      await expect(second).not.toContainText(/B\.L\d/);
      await expect(second.getByRole("rowheader").first()).toHaveAttribute("title", /^B\.L\d\./);
    });

    for (const file of ["xrr-film.refl", "pnr-two-spin.refl"]) {
      test(`the whole layer table fits its pane, row buttons included (${file})`, async ({ page }) => {
        if (file !== "xrr-film.refl") {
          await dropFileOnto(page, page.locator(".qzk-library"), fixturePath(file), "text/plain");
          await waitForDatasetCount(page, 2);
          await page.getByLabel("data set 1", { exact: true }).selectOption({ label: file });
          await page.getByLabel("data set 1 spin", { exact: true }).selectOption({ index: 1 });
          await expect(page.getByRole("columnheader", { name: /mSLD/ })).toHaveCount(1);
          await expect(page.getByLabel("reflectivity plots")).toContainText(file); // the preview follows the data set
        }
        const wrap = page.locator(".qzk-ws-tablewrap", { has: page.getByRole("columnheader", { name: /thickness/ }) }).first();
        await expect(wrap.getByRole("button", { name: /^Remove / }).first()).toBeAttached();
        await wrap.evaluate((el) => el.scrollIntoView({ block: "center" }));
        expect(await wrap.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
        await expect(page.getByLabel("Film iSLD")).toHaveCount(0); // absorption is hidden while nothing uses it
        // The row buttons end inside the pane (they show on the selected, hovered or focused row).
        const inPane = async () => {
          const w = (await wrap.boundingBox())!;
          const b = (await wrap.getByRole("button", { name: /^Remove / }).first().boundingBox())!;
          expect(b.x + b.width, "Remove ends inside the table pane").toBeLessThanOrEqual(w.x + w.width + 0.5);
        };
        await inPane();
        await page.screenshot({ path: test.info().outputPath("table.png") });
        // One more column (absorption, by the column menu) still fits the pane, with every row button.
        await page.getByRole("button", { name: "Columns", exact: true }).first().click();
        await page.getByRole("checkbox", { name: /Absorption/ }).check();
        await expect(wrap.getByLabel(/iSLD$/).first()).toBeVisible();
        expect(await wrap.evaluate((el) => el.scrollWidth - el.clientWidth), "five columns fit").toBeLessThanOrEqual(0);
        await inPane();
        await page.screenshot({ path: test.info().outputPath("table-five.png") });
      });
    }

    test("the layer block is one compact piece: a slim drawing lined up with 26 px rows, the add control in view", async ({ page }) => {
      const wrap = page.locator(".qzk-ws-tablewrap", { has: page.getByRole("columnheader", { name: /thickness/ }) }).first();
      await wrap.evaluate((el) => el.scrollIntoView({ block: "center" }));
      const m = await page.evaluate(() => {
        const samples = document.querySelector(".qzk-ws-samples")!.getBoundingClientRect();
        const foot = document.querySelector(".qzk-ws-foot")!.getBoundingClientRect();
        const draw = document.querySelector(".qzk-ws-stack")!.getBoundingClientRect();
        const rows = Array.from(document.querySelectorAll("tbody tr[data-layer-id]")).map((r) => r.getBoundingClientRect());
        return { block: foot.bottom - samples.top, drawW: draw.width, drawTop: draw.top, drawH: draw.height, rowTop: rows[0].top, rowsH: rows.reduce((a, r) => a + r.height, 0), rowH: rows[0].height };
      });
      expect(m.block, "samples bar, drawing, table and add control").toBeLessThan(200); // was 361 + the add control's absence
      expect(m.drawW).toBeLessThanOrEqual(48);
      expect(Math.abs(m.rowH - 26)).toBeLessThanOrEqual(1);
      expect(Math.abs(m.drawTop - m.rowTop)).toBeLessThanOrEqual(1.5);
      expect(Math.abs(m.drawH - m.rowsH)).toBeLessThanOrEqual(1.5);
      await expect(page.getByRole("button", { name: "+ Add layer" })).toBeInViewport();
      // Clicking a drawn layer selects its row, and a row selects its layer.
      const film = page.getByLabel(/^Name of /).nth(1);
      await film.click();
      await expect(page.locator('svg.qzk-ws-stack .qzk-ws-sel')).toHaveCount(1);
      // The key draws the two states as the dots do: free filled, fixed hollow.
      await page.getByRole("button", { name: "Nickel thickness fixed" }).click();
      await page.getByRole("button", { name: "Nickel roughness fixed" }).click();
      await page.mouse.move(5, 5);
      const fill = (sel: string) => page.locator(sel).first().evaluate((el) => getComputedStyle(el).backgroundColor);
      expect(await fill(".qzk-ws-key-i:nth-child(1) .qzk-ws-dot-mark")).toBe(await fill('.qzk-ws-dot[aria-pressed="true"] .qzk-ws-dot-mark'));
      expect(await fill(".qzk-ws-key-i:nth-child(2) .qzk-ws-dot-mark")).toBe(await fill('.qzk-ws-dot[aria-pressed="false"] .qzk-ws-dot-mark'));
      expect(await fill(".qzk-ws-key-i:nth-child(1) .qzk-ws-dot-mark")).not.toBe(await fill(".qzk-ws-key-i:nth-child(2) .qzk-ws-dot-mark"));
      await page.screenshot({ path: test.info().outputPath("block.png") });
    });

    test("repeated resizing never grows a plot", async ({ page }) => {
      const sizes = [[1440, 900], [1300, 820], [1440, 900], [1200, 760], [1440, 900]] as const;
      const heights: number[] = [];
      for (const [w, h] of sizes) {
        await page.setViewportSize({ width: w, height: h });
        await page.waitForTimeout(500);
        const b = await boxes(page, ["ws-r-plot", "ws-sld-plot"]);
        heights.push(Math.round(b["ws-r-plot"].height));
        for (const id of ["ws-r-plot", "ws-sld-plot"]) expect(b[id].height, `${id} at ${w}x${h}`).toBeLessThan(h);
      }
      expect(Math.abs(heights[0] - heights[2])).toBeLessThanOrEqual(1);
      expect(Math.abs(heights[0] - heights[4])).toBeLessThanOrEqual(1);
    });
  });
}

test.describe("Reflectometry workspace, one column (classic, 1100x760)", () => {
  test.setTimeout(180_000);
  test("the R(Q) plot and its residuals stay in view while the page scrolls", async ({ page }) => {
    await page.setViewportSize({ width: 1100, height: 760 });
    await classicLayout(page);
    await gotoApp(page);
    await open(page);
    const ids = ["ws-r-plot", "ws-residual-plot"] as const;
    await fit(page);
    const start = await allInView(page, ids);
    await scrollLeftToEnd(page);
    same(start, await allInView(page, ids), ids);
    await expect(page.getByRole("button", { name: "Run fit", exact: true })).toBeInViewport();
    // The sticky plot covers nothing: the SLD profile, last on the page, ends up below it, fully visible.
    const sld = (await allInView(page, ["ws-sld-plot"]))["ws-sld-plot"];
    const sticky = (await page.getByLabel("reflectivity plots").boundingBox())!;
    expect(sld.y).toBeGreaterThanOrEqual(sticky.y + sticky.height - 1);
  });
});
