// The two ways to export a figure: Quick export (one click, a format asked
// once) and Export figure…. A browser tab downloads; the installed app (real
// sidecar, fake shell dialogs) writes the file beside the data or the project
// with no dialog. Real backend, real files.

import { expect, test, type Page } from "@playwright/test";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { dropFileOnto } from "../utils/dnd";
import { exportView } from "../utils/exportView";
import { startFakeShell, type FakeShell } from "../utils/fakeShell";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { clickMenuPath } from "../utils/menu";
import { runPaletteCommand } from "../utils/palette";

const question = (page: Page) => page.getByRole("dialog", { name: "Quick export" });

test("Quick export asks once, then downloads with no dialog @core", async ({ page }) => {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("two-channel.csv"));
  await waitForDatasetCount(page, 1);

  await page.getByRole("button", { name: "Quick export", exact: true }).filter({ visible: true }).first().click();
  await expect(question(page)).toContainText("Preferences");
  await question(page).getByLabel("Quick export format").selectOption("svg");
  let download = page.waitForEvent("download");
  await question(page).getByRole("button", { name: "Export", exact: true }).click();
  expect((await download).suggestedFilename()).toBe("two-channel.svg");

  // The button now names the format, and asks nothing.
  download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Quick export (SVG)", exact: true }).filter({ visible: true }).first().click();
  expect((await download).suggestedFilename()).toBe("two-channel.svg");
  await expect(question(page)).toHaveCount(0);

  // The File menu has the two ways and none of the old rows.
  await page.getByRole("menuitem", { name: "File", exact: true }).click();
  await expect(page.getByRole("menuitem", { name: /^Export figure again|^As (PDF|SVG|PNG)/ })).toHaveCount(0);
  download = page.waitForEvent("download");
  await clickMenuPath(page, "Quick export (SVG)");
  expect((await download).suggestedFilename()).toBe("two-channel.svg");

  // An old per-format id opens the export window on that format.
  await runPaletteCommand(page, "Export PNG…");
  await expect(exportView(page).getByRole("button", { name: "Export PNG…", exact: true })).toBeVisible({ timeout: 15_000 });
});

test.describe("in the installed app", () => {
  let dir = "";
  let shell: FakeShell;

  test.beforeAll(async () => {
    test.setTimeout(120_000); // a cold server import
    dir = realpathSync(mkdtempSync(path.join(tmpdir(), "qz-quick-")));
    shell = await startFakeShell(path.join(dir, "config"));
  });

  test.afterAll(async () => {
    await shell?.stop();
    rmSync(dir, { recursive: true, force: true });
  });

  test("writes beside the data, then the project, never over a file @core", async ({ page }) => {
    test.setTimeout(90_000);
    const data = path.join(dir, "data", "run.csv");
    mkdirSync(path.dirname(data));
    copyFileSync(fixturePath("two-channel.csv"), data);
    mkdirSync(path.join(dir, "proj"));
    const downloads: string[] = [];
    page.on("download", (d) => downloads.push(d.suggestedFilename()));

    await gotoApp(page, shell.origin);
    await runPaletteCommand(page, "Import data");
    shell.reply((await shell.nextDialog()).id, [data]);
    await waitForDatasetCount(page, 1);
    const asked = shell.requests.length;

    // Never saved: beside the imported data, with no dialog. The question comes once.
    await runPaletteCommand(page, "Quick export");
    await question(page).getByLabel("Quick export format").selectOption("pdf");
    await question(page).getByRole("button", { name: "Export", exact: true }).click();
    const first = path.join(dir, "data", "run.pdf");
    await expect.poll(() => existsSync(first)).toBe(true);
    await expect(page.getByText(`Saved ${first}`).first()).toBeVisible();
    await runPaletteCommand(page, "Quick export");
    await expect.poll(() => readdirSync(path.join(dir, "data")).sort()).toEqual(["run (2).pdf", "run.csv", "run.pdf"]);
    await expect(question(page)).toHaveCount(0);
    expect(shell.requests).toHaveLength(asked);
    expect(readFileSync(first).subarray(0, 5).toString("latin1")).toBe("%PDF-");

    // Saved: beside the project file.
    await runPaletteCommand(page, "Save as…");
    shell.reply((await shell.nextDialog()).id, [path.join(dir, "proj", "p.dwk")]);
    await expect.poll(() => existsSync(path.join(dir, "proj", "p.dwk"))).toBe(true);
    await runPaletteCommand(page, "Quick export");
    await expect.poll(() => existsSync(path.join(dir, "proj", "run.pdf"))).toBe(true);
    expect(shell.requests).toHaveLength(asked + 1);
    expect(downloads).toEqual([]);
  });
});
