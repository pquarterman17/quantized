// axe-core over the main surfaces (WCAG 2.1 AA + 2.2 target size). Fails on any
// serious or critical violation. QZ_A11Y_REPORT=<file> appends every violation
// (all impacts) as JSON lines, for auditing: see e2e/README.md.
import fs from "node:fs";

import { expect, test, type Locator, type Page } from "@playwright/test";

import { runAxe } from "../utils/axe";
import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { classicLayout, gotoApp, launchPath, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

/** Violations that cannot be fixed yet: `rule id` -> why. Keep short. */
const ALLOWED: Record<string, string> = {
  // Experimental rule. Palette options and the fit-status chip are named by
  // their visible label first; the extra visible text (description, shortcut,
  // message count) is carried by aria-describedby or restated, so speech-input
  // users can still say what they see (WCAG 2.5.3).
  "label-content-name-mismatch": "name starts with the visible label",
};

async function audit(page: Page, surface: string, rules?: string[]): Promise<void> {
  const found = await runAxe(page, rules);
  const report = process.env.QZ_A11Y_REPORT;
  if (report) fs.appendFileSync(report, JSON.stringify({ surface, found }) + "\n");
  const bad = found.filter((v) => (v.impact === "serious" || v.impact === "critical") && !(v.id in ALLOWED));
  expect.soft(bad.map((v) => `${v.impact} ${v.id} x${v.nodes.length}: ${v.nodes[0]!.target}`), surface).toEqual([]);
}

async function loadData(page: Page): Promise<void> {
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("../../../src/quantized/samples/demo_vsm.csv"));
  await waitForDatasetCount(page, 1);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("two-peaks.csv"));
  await waitForDatasetCount(page, 2);
}

type Store = { getState: () => Record<string, (v: unknown) => void> };
async function appearance(page: Page, theme: string, accent: string, density: string): Promise<void> {
  await page.evaluate(
    ([t, a, d]) => {
      const s = (window as unknown as { __qz: { useApp: Store } }).__qz.useApp.getState();
      s.setTheme!(t);
      s.setAccent!(a);
      s.setDensity!(d);
    },
    [theme, accent, density],
  );
}

/** Close whatever a palette command opened, so surfaces are audited alone. */
async function dismiss(page: Page): Promise<void> {
  for (let i = 0; i < 3; i++) await page.keyboard.press("Escape");
}

const THEMES = ["dark", "light"];

test("empty first-run state", async ({ page }) => {
  await gotoApp(page);
  for (const t of THEMES) {
    await appearance(page, t, "violet", "regular");
    await audit(page, `empty ${t}`);
  }
});

for (const layout of ["window", "classic"]) {
  test(`shell, library, inspector (${layout} layout)`, async ({ page }) => {
    test.setTimeout(180_000);
    if (layout === "classic") await classicLayout(page);
    await gotoApp(page);
    await loadData(page);
    for (const t of THEMES) {
      await appearance(page, t, "violet", "regular");
      await audit(page, `${layout} shell ${t}`);
    }
    for (const accent of ["teal", "ocean", "amber", "rose"])
      for (const t of THEMES) {
        await appearance(page, t, accent, "compact");
        await audit(page, `${layout} shell ${t} ${accent}`, ["color-contrast", "target-size"]);
      }
    await appearance(page, "dark", "violet", "comfy");
    await audit(page, `${layout} shell comfy`, ["color-contrast", "target-size"]);
    await appearance(page, "dark", "violet", "regular");

    await page.locator("[data-ds-id]").first().click({ button: "right" });
    await expect(page.getByRole("menu").first()).toBeVisible();
    await audit(page, `${layout} library context menu`);
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "Library browser" }).click();
    for (const mode of ["Table", "Tiles"]) {
      await page.getByRole("group", { name: "Library browser layout" }).getByRole("button", { name: mode }).click();
      for (const t of THEMES) {
        await appearance(page, t, "violet", "regular");
        await audit(page, `${layout} library ${mode} ${t}`);
      }
    }
  });
}

/** A palette command and a control that exists only once its surface has loaded. */
const tool = (id: string) => (page: Page) => page.locator(`[data-tool-window="${id}"] .qzk-win-body :is(input, select, button):visible`);
const dialog = (name: string | RegExp, role: "dialog" | "alertdialog" = "dialog") => (page: Page) =>
  page.getByRole(role, { name }).getByRole("button");
const DIALOGS: [string, (page: Page) => Locator][] = [
  ["Curve fit…", tool("curvefit")],
  ["Peak analyzer…", tool("peakwizard")],
  ["Baseline…", tool("baseline")],
  ["Signal processing…", tool("signal-processing")],
  ["Statistical tests…", tool("stats-tests")],
  ["Fit Y by X…", tool("fit-y-by-x")],
  ["Reflectometry workspace…", (page) => page.locator("input.qzk-ws-num:visible")],
  ["Import with options…", tool("importwizard")],
  ["Export figure…", tool("figurebuilder")],
  ["Export worksheet…", dialog("Export worksheet")],
  ["Preferences…", dialog("Preferences")],
  ["Keyboard shortcuts", dialog("Keyboard & mouse shortcuts")],
  ["Delete all…", dialog("Delete everything?", "alertdialog")],
];

for (const [command, surface] of DIALOGS) {
  test(`dialog: ${command}`, async ({ page }) => {
    await classicLayout(page);
    await gotoApp(page);
    await loadData(page);
    await expect(surface(page)).toHaveCount(0);
    // "Import with options…" asks for the file first (plan 6.4); no other command here opens a picker.
    page.once("filechooser", (chooser) => void chooser.setFiles(fixturePath("linear-ramp.csv")));
    await runPaletteCommand(page, command);
    await expect(surface(page).first()).toBeVisible({ timeout: 15_000 });
    for (const t of THEMES) {
      await appearance(page, t, "violet", "regular");
      await audit(page, `${command} ${t}`);
    }
    await dismiss(page);
  });
}

// The loop above uses the classic layout; the default layout frames a tool
// window differently (title bar, dock slots).
test("tool window in the window layout: Curve fit…", async ({ page }) => {
  await gotoApp(page);
  await loadData(page);
  await runPaletteCommand(page, "Curve fit…");
  const frame = page.getByRole("region", { name: "Curve fit", exact: true });
  await expect(frame.getByRole("button", { name: "Fit", exact: true })).toBeVisible({ timeout: 15_000 });
  for (const t of THEMES) {
    await appearance(page, t, "violet", "regular");
    await audit(page, `window layout curve fit ${t}`);
  }
});

test("command palette and toast", async ({ page }) => {
  await gotoApp(page);
  await loadData(page);
  await page.keyboard.press("Control+k");
  await expect(page.getByPlaceholder("Type a command…")).toBeVisible();
  for (const t of THEMES) {
    await appearance(page, t, "violet", "regular");
    await audit(page, `palette ${t}`);
  }
  await page.keyboard.press("Escape");
  await expect(page.getByPlaceholder("Type a command…")).toBeHidden();
  for (const t of THEMES) {
    await appearance(page, t, "violet", "regular");
    for (const kind of ["info", "ok", "danger"]) {
      const message = `${kind} toast, ${t}`;
      await page.evaluate(([m, k]) => (window as unknown as { __qz: { toast: (m: string, k: string) => void } }).__qz.toast(m!, k), [message, kind]);
      await expect(page.locator(".qzk-toast", { hasText: message })).toBeVisible();
      await audit(page, `toast ${kind} ${t}`);
    }
  }
});

test("calculator view", async ({ page }) => {
  await page.goto(launchPath("view=calc&harness"));
  await expect(page.locator("main, [role=main]").first()).toBeVisible();
  await audit(page, "calc");
});
