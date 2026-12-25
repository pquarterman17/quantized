// The Figure Page says what its render could not fit. A free page of default boxes is fitted to its numbers and titles and
// shows no message; panels the user placed stay exactly where they are, and when their text still runs into a neighbour the
// window lists it beside the preview, naming the panels. The first panel with two channels gets a right axis by rewriting the app's own render request.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

interface WirePanel { figure?: { dataset?: { labels?: string[] }; y_keys?: number[]; y2_keys?: number[]; y2_label?: string } }

async function rightAxisOnFirstPanel(page: Page): Promise<void> {
  await page.route("**/api/export/figure-page", async (route) => {
    const body = route.request().postDataJSON() as { panels: WirePanel[] };
    const first = body.panels.map((p) => p.figure).find((f) => (f?.dataset?.labels?.length ?? 0) >= 2); // the first panel with a channel to spare
    if (first) Object.assign(first, { y_keys: [0, 1], y2_keys: [1], y2_label: "R (Ohm)" });
    await route.continue({ postData: JSON.stringify(body) });
  });
}

test("a default free page shows no message; placed panels that collide are named beside the preview", async ({ page }) => {
  test.setTimeout(120_000);
  await gotoApp(page);
  for (const [i, name] of ["three-channel.csv", "two-channel.csv", "dataset-a.csv"].entries()) {
    await dropFileOnto(page, page.locator(".qzk-library"), fixturePath(name));
    await waitForDatasetCount(page, i + 1);
  }
  await rightAxisOnFirstPanel(page);
  await runPaletteCommand(page, "Multi-panel figure");
  const win = page.locator(".qzk-win").filter({ has: page.getByText(/^Multi-panel figure/) });
  await expect(win).toBeVisible();
  await win.getByLabel("Grid columns").fill("3");
  const datasets = win.locator('button[title^="Click to assign"], button[data-native-title^="Click to assign"]'); // the tooltip layer holds the title while hovered
  for (let i = 0; i < 3; i++) await datasets.nth(i).click();
  // the preview render of the free page (every panel at its own rect): registered before the choice that causes it
  const freeRender = page.waitForResponse((r) => {
    if (new URL(r.url()).pathname !== "/api/export/figure-page") return false;
    const panels = (r.request().postDataJSON() as { panels: { page_rect?: unknown }[] }).panels;
    return panels.length === 3 && panels.every((p) => p.page_rect !== undefined);
  });
  await win.getByLabel("Placement").selectOption("free");
  const preview = win.getByAltText("figure page preview");
  await expect(preview).toBeVisible({ timeout: 20_000 });
  await expect(win.getByTestId("figurepage-render-notes")).toHaveCount(0); // default boxes: fitted, nothing to say
  const drawn = `data:image/png;base64,${(await (await freeRender).body()).toString("base64")}`;
  await expect(preview).toHaveAttribute("src", drawn); // the preview shows that page, so its notes are in too
  await expect(win.getByTestId("figurepage-render-notes")).toHaveCount(0);
  await win.screenshot({ path: test.info().outputPath("default-three-panel-right-axis.png") });

  // the user places panel (a) and panel (b) nearly on top of each other: kept exactly, and said
  await win.locator("[data-slot-index='0']").click();
  await win.getByLabel("Left").fill("8");
  await win.getByLabel("Width").fill("40");
  await win.locator("[data-slot-index='1']").click();
  await win.getByLabel("Left").fill("50");
  await win.getByLabel("Width").fill("40");
  const notes = win.getByTestId("figurepage-render-notes");
  await expect(notes).toBeVisible({ timeout: 20_000 });
  await expect(notes).toContainText(/panel \([ab]\)/i);
  expect(await win.locator("[data-slot-index='0']").count()).toBe(1);
  await win.screenshot({ path: test.info().outputPath("placed-collision-with-message.png") });
});
