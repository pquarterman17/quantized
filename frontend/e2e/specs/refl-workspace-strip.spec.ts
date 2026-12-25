// The sample strip and the SLD plot of the reflectometry workspace, in BOTH layouts: the strip shares the plot's depth axis to
// the pixel (measured here in px, at two widths and after a zoom), a click selects a layer in strip, plot and table both ways,
// and four data sets of two cross sections each draw as four colours with two marks, never offset within a data set.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";
import { sampleTabFirst, chooseRadiation, expectSpins } from "../utils/reflWs";

async function openWorkspace(page: Page, file: string): Promise<void> {
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath(file), "text/plain");
  await waitForDatasetCount(page, 1);
  await runPaletteCommand(page, "Reflectometry workspace…");
  await expect(page.getByTestId("ws-r-plot")).toBeVisible();
}

type Box = { x: number; y: number; width: number; height: number };

/** The plot area of the SLD plot and the strip's own span, in page px. */
async function edges(page: Page) {
  await expect(page.getByTestId("ws-strip")).toBeVisible({ timeout: 30_000 });
  const over = (await page.getByTestId("ws-sld-plot").locator(".u-over").boundingBox()) as Box;
  const segs = page.getByTestId("ws-strip").locator(".qzk-wss-row").first().locator(".qzk-wss-seg");
  const first = (await segs.first().boundingBox())!;
  const last = (await segs.last().boundingBox())!;
  return { over, plotLeft: over.x, plotRight: over.x + over.width, stripLeft: first.x, stripRight: last.x + last.width };
}

/** Waits for the strip and the plot to agree, and hands back the plot area as it then was. */
async function aligned(page: Page, what: string): Promise<Box> {
  let over: Box | undefined;
  // The strip follows the plot's frame one render behind it, and a plot being rebuilt has no box: read until they agree.
  await expect(async () => {
    const e = await edges(page);
    over = e.over;
    expect(Math.abs(e.stripLeft - e.plotLeft), `${what}: left edge`).toBeLessThanOrEqual(1);
    expect(Math.abs(e.stripRight - e.plotRight), `${what}: right edge`).toBeLessThanOrEqual(1);
  }).toPass({ timeout: 15_000 });
  return over as Box;
}

for (const layout of ["classic", "windows"] as const) {
  test.describe(`Reflectometry sample strip (${layout} layout)`, () => {
    test.setTimeout(100_000);
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      if (layout === "classic") await classicLayout(page);
      await sampleTabFirst(page);
      await gotoApp(page);
    });

    test("lines up with the SLD plot's depth axis to the pixel at every width and zoom", async ({ page }) => {
      await openWorkspace(page, "xrr-film.refl");
      await aligned(page, "1440 wide");
      await page.setViewportSize({ width: 1180, height: 820 });
      await page.waitForTimeout(600);
      await aligned(page, "1180 wide");
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.waitForTimeout(600);
      // A layer edge sits at the pixel the axis gives its depth: the substrate surface is depth 0.
      const film = page.getByTestId("ws-strip").getByRole("button", { name: /^Nickel/ }).first();
      const before = (await film.locator(".qzk-wss-seg").boundingBox())!;
      // Zoom the plot to its left half by dragging over it: the strip follows, and still ends where the plot area ends.
      const over = await aligned(page, "before the zoom");
      await page.mouse.move(over.x + over.width * 0.2, over.y + over.height * 0.5);
      await page.mouse.down();
      await page.mouse.move(over.x + over.width * 0.6, over.y + over.height * 0.5, { steps: 6 });
      await page.mouse.up();
      await expect.poll(async () => Math.abs(((await film.locator(".qzk-wss-seg").boundingBox())?.width ?? before.width) - before.width), { message: "the strip zoomed with the graph" }).toBeGreaterThan(5);
      await aligned(page, "after a zoom");
      await page.screenshot({ path: test.info().outputPath("zoomed.png") });
    });

    test("a click selects the layer in the strip, the graph and the table, both ways", async ({ page }) => {
      await openWorkspace(page, "xrr-film.refl");
      const strip = page.getByTestId("ws-strip");
      await expect(strip).toBeVisible({ timeout: 30_000 });
      const selectedRow = page.locator("tbody tr[data-layer-id][aria-selected=true]");
      // strip -> table and plot
      await strip.getByRole("button", { name: /^Nickel/ }).first().click();
      await expect(strip.getByRole("button", { name: /^Nickel/ }).first()).toHaveAttribute("aria-pressed", "true");
      await expect(selectedRow).toHaveCount(1);
      await expect(selectedRow.getByLabel(/^Name of /)).toHaveValue("Nickel");
      // table -> strip: a row picked in the table is the pressed segment of the strip
      await page.locator("tbody tr[data-layer-id]").nth(2).locator("td").first().click(); // the substrate
      await expect(strip.getByRole("button", { name: /^Silicon/ })).toHaveAttribute("aria-pressed", "true");
      await expect(strip.getByRole("button", { pressed: true })).toHaveCount(1);
      await page.getByLabel("Name of Nickel").click();
      await expect(strip.getByRole("button", { name: /^Nickel/ }).first()).toHaveAttribute("aria-pressed", "true");
      await expect(strip.getByRole("button", { pressed: true })).toHaveCount(1);
      // plot -> strip and table: a click on the profile inside the film's depth range
      const film = (await strip.getByRole("button", { name: /^Nickel/ }).first().locator(".qzk-wss-seg").boundingBox())!;
      const over = await aligned(page, "before the click on the profile");
      await page.mouse.click(film.x + film.width / 2, over.y + over.height / 2);
      await expect(strip.getByRole("button", { name: /^Nickel/ }).first()).toHaveAttribute("aria-pressed", "true");
      await expect(selectedRow.getByLabel(/^Name of /)).toHaveValue("Nickel");
      // the keyboard reaches the strip: one tab stop, arrows move the selection
      await strip.getByRole("button", { name: /^Nickel/ }).first().focus();
      await page.keyboard.press("ArrowRight");
      await expect(strip.getByRole("button", { pressed: true })).toHaveCount(1);
      await expect(strip.getByRole("button", { name: /^Nickel/ }).first()).toHaveAttribute("aria-pressed", "false");
      await expect(strip.getByRole("button", { pressed: true })).toBeFocused(); // focus follows the selection a frame later
      await page.keyboard.press("ArrowLeft");
      await expect(strip.getByRole("button", { name: /^Nickel/ }).first()).toHaveAttribute("aria-pressed", "true");
    });

    test("two domains: a second thin strip on the same axis, and the whole depth range in view", async ({ page }) => {
      await openWorkspace(page, "pnr-two-domain.refl");
      await chooseRadiation(page, "Neutron");
      await page.getByLabel("second stack starts as").selectOption("domain");
      await page.getByRole("checkbox", { name: /Second domain/ }).check();
      await expect(page.getByRole("group", { name: "Second stack strip" })).toBeVisible({ timeout: 30_000 });
      await aligned(page, "two domains");
      // the substrate (negative distance) is in view on the left: the angle plot's blank ends do not trim the shared axis
      const strip = page.getByTestId("ws-strip");
      await expect(strip.getByRole("group", { name: "Sample strip" }).getByRole("button", { name: /^Silicon/ })).toBeVisible();
      const sub = (await strip.getByRole("group", { name: "Sample strip" }).getByRole("button", { name: /^Silicon/ }).locator(".qzk-wss-seg").boundingBox())!;
      expect(sub.width, "the substrate has room on the left of the graph").toBeGreaterThan(20);
      // both strips span the same plot area
      const rows = strip.locator(".qzk-wss-row");
      const [a, b] = [(await rows.nth(0).locator(".qzk-wss-seg").first().boundingBox())!, (await rows.nth(1).locator(".qzk-wss-seg").first().boundingBox())!];
      expect(Math.abs(a.x - b.x)).toBeLessThanOrEqual(1);
    });

    test("four data sets of two cross sections: four colours, two marks each, one decade each", async ({ page }) => {
      await openWorkspace(page, "pnr-four-fields.refl");
      // the file's columns (R1++ R1-- ... R4--) are four data sets of two cross sections already
      await expectSpins(page, ["+", "-", "+", "-", "+", "-", "+", "-"]);
      const chips = page.getByRole("group", { name: "Data sets" }).getByTestId("ws-plot-chip");
      await expect(chips).toHaveCount(4);
      const text = await chips.allTextContents();
      expect(text[0]).not.toMatch(/×10/);
      // The decade is on hover and beside each curve in the plot, not written on the chip (one row of short chips).
      const titles = await chips.evaluateAll((els) => els.map((e) => e.getAttribute("title") ?? ""));
      expect(titles.slice(1).map((t) => /×10(⁻[¹²³])/.exec(t)?.[1])).toEqual(["⁻¹", "⁻²", "⁻³"]);
      for (const t of titles) expect(t).toMatch(/\+\+.*--/); // the cross sections are on hover
      await page.screenshot({ path: test.info().outputPath("four-fields.png") });
    });
  });
}
