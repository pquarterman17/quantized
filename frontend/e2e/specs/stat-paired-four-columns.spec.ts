// Stat Stage before-after (paired) plot of FOUR columns through a real browser against the real backend: the "+ then" list
// joins the further columns (`pairedMore`), the export request carries all four with their names, and the real route draws
// one polyline per subject. With QZ_SHOTS_DIR set it also writes the screen and the export picture there (screenshots for review).
// Not `@core`: a DOM list and a network payload.

import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

interface StatplotBody {
  kind: string;
  data: number[][];
  labels: string[];
  fmt: string;
  dist3?: { type: string; ci?: boolean };
}

type Qz = { __qz: { useApp: { getState: () => { statPicks: Record<string, unknown> }; setState: (p: object) => void } } };

async function exportBody(page: Page): Promise<StatplotBody> {
  const [req] = await Promise.all([
    page.waitForRequest((r) => r.url().includes("/api/export/statplot-figure") && r.method() === "POST"),
    (async () => {
      await page.getByRole("button", { name: "⤓ Export", exact: true }).click();
      await page.getByRole("dialog", { name: /Export figure/ }).getByRole("button", { name: "Export", exact: true }).click();
    })(),
  ]);
  expect((await req.response())?.status()).toBe(200);
  return req.postDataJSON() as StatplotBody;
}

test("a four-column before-after is joined by one line per subject on screen and in the export", async ({ page }) => {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("paired-four-columns.csv"));
  await waitForDatasetCount(page, 1);
  await runPaletteCommand(page, "Toggle statistics view");
  await page.evaluate(() =>
    (window as unknown as Qz).__qz.useApp.setState({ statPicks: { mode: "paired", histCols: [1], pairedCi: true } }),
  );

  // Two columns first: the plain pair, no further column picked.
  const then = page.locator('summary[title^="Join further columns"]').locator(".."); // stays the same list as its summary text changes
  await expect(then).toBeVisible();
  await then.locator("summary").click();
  await then.getByLabel("Week 8").check();
  await then.getByLabel("Week 12").check();
  await expect(then.locator("summary")).toHaveText("+ 2 columns");
  const picks = await page.evaluate(() => (window as unknown as Qz).__qz.useApp.getState().statPicks);
  expect(picks).toMatchObject({ mode: "paired", histCols: [1], pairedMore: [2, 3] });

  const shots = process.env.QZ_SHOTS_DIR;
  if (shots) {
    mkdirSync(shots, { recursive: true });
    await page.waitForTimeout(600); // the canvas settles after the draw
    await page.locator("canvas").first().screenshot({ path: path.join(shots, "paired-four-screen.png") });
  }

  const body = await exportBody(page);
  expect(body.kind).toBe("paired");
  expect(body.data).toHaveLength(4);
  expect(body.labels).toEqual(["Week 0", "Week 4", "Week 8", "Week 12"]);
  expect(body.dist3).toMatchObject({ type: "paired", ci: true });

  if (shots) {
    const png = await page.request.post("/api/export/statplot-figure", { data: { ...body, fmt: "png", dpi: 200 } });
    expect(png.status()).toBe(200);
    writeFileSync(path.join(shots, "paired-four-export.png"), await png.body());
  }

  // Unticking the further columns is the plain pair again: two columns in the request.
  await then.getByLabel("Week 8").uncheck();
  await then.getByLabel("Week 12").uncheck();
  const pair = await exportBody(page);
  expect(pair.data).toHaveLength(2);
  expect(pair.labels).toEqual(["Week 0", "Week 4"]);
});
