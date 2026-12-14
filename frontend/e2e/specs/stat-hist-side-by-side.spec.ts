// Stat Stage histogram of several columns, "Side by side" layout (clustered bars), through a real browser against the real
// backend: the layout select writes the picks, the export request asks for the clustered layout (`dist3.side`), and the real
// route draws it. With QZ_SHOTS_DIR set it also writes the screen and the export picture there (screenshots for review).
// Not `@core`: a DOM select and a network payload.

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
  dist3?: { type: string; stack: boolean; side?: boolean; percent?: boolean };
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

test("a three-column histogram is drawn side by side on screen and in the export", async ({ page }) => {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("hist-three-columns.csv"));
  await waitForDatasetCount(page, 1);
  await runPaletteCommand(page, "Toggle statistics view");
  await page.evaluate(() =>
    (window as unknown as Qz).__qz.useApp.setState({ statPicks: { mode: "histogram", histCols: [1, 2], bins: "sturges" } }),
  );

  const layout = page.locator("label").filter({ hasText: /^layout/ }).locator("select");
  await expect(layout).toHaveValue("overlaid");
  await layout.selectOption("side");
  await expect(layout).toHaveValue("side");
  const picks = await page.evaluate(() => (window as unknown as Qz).__qz.useApp.getState().statPicks);
  expect(picks).toMatchObject({ histSide: true, histStack: false });

  const shots = process.env.QZ_SHOTS_DIR;
  if (shots) {
    mkdirSync(shots, { recursive: true });
    await page.waitForTimeout(600); // the canvas settles after the draw
    await page.locator("canvas").first().screenshot({ path: path.join(shots, "hist-side-by-side-screen.png") });
  }

  const body = await exportBody(page);
  expect(body.kind).toBe("histogram");
  expect(body.data).toHaveLength(3);
  expect(body.dist3).toMatchObject({ type: "stack", stack: false, side: true });

  if (shots) {
    const png = await page.request.post("/api/export/statplot-figure", { data: { ...body, fmt: "png", dpi: 200 } });
    expect(png.status()).toBe(200);
    writeFileSync(path.join(shots, "hist-side-by-side-export.png"), await png.body());
  }

  // Back to stacked: the request names the stack, never both.
  await layout.selectOption("stacked");
  const stacked = await exportBody(page);
  expect(stacked.dist3).toMatchObject({ type: "stack", stack: true });
  expect(stacked.dist3?.side).toBeFalsy();
});
