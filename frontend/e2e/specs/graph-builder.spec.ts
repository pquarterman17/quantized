// Journey (e) — Build a plot in the Graph Builder, Save it as a named
// PlotSpec (PlotSpecBar, GUI_INTERACTION_PLAN #11), reopen it, verify state
// restores (GUI_INTERACTION_PLAN #15). ZoneWell's click-to-assign <select>
// (the "keyboard / assistive-tech path", not the CHANNEL_DND drag) is used
// throughout — a real <select> commit through a real browser, not a fired
// jsdom change event. Not tagged `@core` — DOM form controls, not
// canvas/pointer-capture territory — runs at the 100% baseline only.

import { expect, type Locator, type Page, test } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

/** A ZoneWell by its exact title ("X"/"Y"/"Group"/"Facet") — `hasText`
 *  substring matching is unsafe here (the Y well's own hint text, "value
 *  axis…", contains a lowercase "x", so a plain `hasText: "X"` filter
 *  false-matches it too). */
function wellByTitle(page: Page, title: string): Locator {
  return page.locator(".qzk-zone-well").filter({ has: page.getByText(title, { exact: true }) });
}

test("build, save, and reopen a Graph Builder PlotSpec", async ({ page }) => {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("two-channel.csv"));
  await waitForDatasetCount(page, 1);

  // Open via the Command Palette (mouse-optional entry point; the plan's #11
  // command lives in commands/analysisCommands.ts — a curated action, so
  // immune to the registry-publish race `runPaletteCommand` guards against,
  // but shares the driver for consistency; see utils/palette.ts).
  await runPaletteCommand(page, "Graph Builder");

  const builder = page.locator(".qzk-glass").filter({ has: page.getByText("Graph builder", { exact: true }) });
  await expect(builder).toBeVisible();

  // exact: true — the error-bar wells' labels ("Assign a channel to Y error")
  // are substring-supersets of the X/Y labels, so the default matching would
  // resolve to two elements.
  await page.getByLabel("Assign a channel to X", { exact: true }).selectOption({ label: "Resistance" });
  await page.getByLabel("Assign a channel to Y", { exact: true }).selectOption({ label: "Voltage" });
  await page.getByLabel("Assign a channel to Y", { exact: true }).selectOption({ label: "Resistance" });

  await expect(wellByTitle(page, "X").locator(".qzk-zone-chip")).toContainText("Resistance");
  const yChips = wellByTitle(page, "Y").locator(".qzk-zone-chip");
  await expect(yChips).toHaveCount(2);
  await page.getByRole("button", { name: "Move Resistance earlier" }).click();
  await expect(yChips.nth(0)).toContainText("Resistance");
  await expect(yChips.nth(1)).toContainText("Voltage");

  // ── Save As a named PlotSpec ────────────────────────────────────────────
  await page.getByRole("button", { name: "Save As…" }).click();
  await page.locator(".qz-dialog input").fill("E2E test graph");
  await page.locator(".qz-dialog").getByRole("button", { name: "Save" }).click();

  // Two matches once saved: the PlotSpecBar header's active-spec name span
  // AND the (still-collapsed) "Saved plot recipes" list row — `.first()` is the
  // visible header.
  await expect(page.getByText("E2E test graph", { exact: true }).first()).toBeVisible();

  const saved = await page.evaluate(
    () =>
      (
        window as unknown as {
          __qz: { useApp: { getState: () => { savedPlotSpecs: { name: string; spec: unknown }[] } } };
        }
      ).__qz.useApp.getState().savedPlotSpecs,
  );
  expect(saved).toHaveLength(1);
  expect(saved[0].name).toBe("E2E test graph");
  expect((saved[0].spec as { zones: { y: { channel: number }[] } }).zones.y.map((r) => r.channel)).toEqual([0, 1]);

  // ── Reset the builder (clears the wells), then reopen the saved graph via
  //    PlotSpecBar's "Saved plot recipes" list and verify the wells restore ──────
  // exact: true — a plain "Reset" substring also matches the plot toolbar's
  // unrelated "Reset View" button (aria-label).
  await page.getByRole("button", { name: "Reset to defaults", exact: true }).click();
  await expect(wellByTitle(page, "X").locator(".qzk-zone-chip")).toHaveCount(0);

  // Scoped to the `<summary>` tag: an unscoped text search for "Saved
  // graphs" also false-matches the PlotSpecBar header row, whose
  // concatenated text ("Unsaved plot recipe" + "Save" + "Save As…") happens to
  // contain "graphSave" — case-insensitively indistinguishable from "graphs".
  await page.locator("summary", { hasText: "Saved plot recipes" }).click(); // expand the collapsed Card
  // exact — Duplicate/Rename/Delete icon buttons all carry
  // `aria-label="<Action> E2E test graph"`, a superset substring match.
  await page.getByRole("button", { name: "E2E test graph", exact: true }).click(); // the Open row

  await expect(wellByTitle(page, "X").locator(".qzk-zone-chip")).toContainText("Resistance");
  await expect(wellByTitle(page, "Y").locator(".qzk-zone-chip").nth(0)).toContainText("Resistance");
  await expect(wellByTitle(page, "Y").locator(".qzk-zone-chip").nth(1)).toContainText("Voltage");

  const activeId = await page.evaluate(
    () =>
      (window as unknown as { __qz: { useApp: { getState: () => { activePlotSpecId: string | null } } } }).__qz
        .useApp.getState().activePlotSpecId,
  );
  expect(activeId).toBeTruthy();
});
