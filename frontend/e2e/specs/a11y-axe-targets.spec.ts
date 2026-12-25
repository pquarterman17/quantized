// What the axe scan (a11y-axe.spec.ts) cannot see: where an enlarged hit area
// lands, and styles that only the computed cascade shows.
import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

async function loadData(page: Page): Promise<void> {
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("two-peaks.csv"));
  await waitForDatasetCount(page, 1);
}

test("a tag's remove target covers none of the tag's label", async ({ page }) => {
  await classicLayout(page);
  await gotoApp(page);
  await loadData(page);
  await page.evaluate(() => {
    type S = { datasets: { id: string }[]; addDatasetTag: (id: string, t: string) => void };
    const s = (window as unknown as { __qz: { useApp: { getState: () => S } } }).__qz.useApp.getState();
    for (const t of ["sampleA", "cooldown", "x"]) s.addDatasetTag(s.datasets[0]!.id, t);
  });
  const chips = page.locator(".qzk-tag:has(.qzk-tag-x)");
  await expect(chips).toHaveCount(3);
  const bad = await chips.evaluateAll((els) =>
    els.flatMap((chip) => {
      const x = chip.querySelector(".qzk-tag-x")!;
      const range = document.createRange();
      range.selectNode(chip.firstChild!);
      const label = range.getBoundingClientRect();
      const out: string[] = [];
      // a px short of the edge: hit testing rounds a point to a whole pixel
      for (let px = label.left + 0.5; px <= label.right - 1; px++)
        for (let py = label.top + 0.5; py < label.bottom; py++)
          if (document.elementFromPoint(px, py) !== chip) out.push(`${chip.textContent}: label point ${px},${py} is covered`);
      // and the remove target is still 24x24 around the drawn glyph
      const r = x.getBoundingClientRect();
      const cx = label.right + 1;
      const cy = r.top + r.height / 2;
      for (const [px, py] of [[cx, cy], [cx + 22.5, cy], [cx + 12, cy - 11.5], [cx + 12, cy + 11.5]] as const)
        if (document.elementFromPoint(px, py) !== x) out.push(`${chip.textContent}: ${px},${py} is not the remove button`);
      return out.slice(0, 3);
    }),
  );
  expect(bad).toEqual([]);

  // The last letter of the label filters; it does not remove.
  const box = await chips.first().evaluate((chip) => {
    const range = document.createRange();
    range.selectNode(chip.firstChild!);
    const r = range.getBoundingClientRect();
    return { x: r.right - 2, y: r.top + r.height / 2 };
  });
  await page.mouse.click(box.x, box.y);
  await expect(page.locator(".qzk-library input").first()).toHaveValue("sampleA");
  const tags = await page.evaluate(() => (window as unknown as { __qz: { useApp: { getState: () => { datasets: { tags?: string[] }[] } } } }).__qz.useApp.getState().datasets[0]!.tags);
  expect(tags).toEqual(["sampleA", "cooldown", "x"]);
});

test("reflectometry workspace fields draw an outline on keyboard focus", async ({ page }) => {
  await classicLayout(page);
  await gotoApp(page);
  await loadData(page);
  await runPaletteCommand(page, "Reflectometry workspace…");
  // One number field of the Data tab, then the layer table's on the Sample tab.
  // Focus, then Tab away and back, so the keyboard is what put the focus there.
  const check = async (field: string): Promise<void> => {
    const input = page.locator(`${field}:visible`).first();
    await input.focus();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Shift+Tab");
    await expect(input).toBeFocused();
    await expect(input).toHaveCSS("outline-style", "solid");
    await expect(input).toHaveCSS("outline-width", "2px");
  };
  await check("input.qzk-ws-num");
  await page.getByRole("tab", { name: "Sample" }).click();
  await check("input.qzk-ws-name-input");
  await check("table input.qzk-ws-num");
});

test("the row menu button's hover fill stays 16x16 inside its 24x24 target", async ({ page }) => {
  await classicLayout(page);
  await gotoApp(page);
  await loadData(page);
  await expect(page.locator(".qzk-menu-btn").first()).toHaveCSS("background-clip", "content-box");
  await expect(page.locator(".qzk-menu-btn").first()).toHaveCSS("width", "24px");
  await expect(page.locator(".qzk-menu-btn").first()).toHaveCSS("padding", "4px 5px 4px 3px");
});

test("the row menu button shows on row hover and on keyboard focus", async ({ page }) => {
  await classicLayout(page);
  await gotoApp(page);
  await loadData(page);
  const row = page.locator(".qzk-ds").first();
  const button = row.locator(".qzk-menu-btn");
  await page.mouse.move(0, 0);
  await expect(button).toHaveCSS("opacity", "0");
  await row.hover();
  await expect(button).toHaveCSS("opacity", "1");
  await page.mouse.move(0, 0);
  await expect(button).toHaveCSS("opacity", "0");
  // Focus, then Tab away and back, so the keyboard is what put the focus there.
  await button.focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  await expect(button).toBeFocused();
  await expect(button).toHaveCSS("opacity", "1");
  await expect(button).toHaveCSS("outline-style", "solid");
});

test("Windows High Contrast keeps a selected row's outline and an on switch's fill", async ({ page }) => {
  await page.emulateMedia({ forcedColors: "active" });
  await classicLayout(page);
  await gotoApp(page);
  await loadData(page);
  const highlight = await page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement("div"));
    probe.style.cssText = "forced-color-adjust: none; background: Highlight";
    const colour = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return colour;
  });
  const row = page.locator(".qzk-ds").first();
  const id = await row.getAttribute("data-ds-id");
  await page.evaluate((i) => (window as unknown as { __qz: { useApp: { setState: (v: object) => void } } }).__qz.useApp.setState({ selectedIds: [i] }), id);
  await expect(row).toHaveClass(/\bselected\b/);
  await expect(row).toHaveCSS("outline-style", "solid");
  await expect(row).toHaveCSS("outline-color", highlight);

  await runPaletteCommand(page, "Preferences…");
  const prefs = page.getByRole("dialog", { name: "Preferences" });
  await prefs.getByRole("tab", { name: "Plot" }).click();
  const grid = prefs.getByRole("switch", { name: "Grid lines" });
  if ((await grid.getAttribute("aria-checked")) !== "true") await grid.click();
  await expect(grid).toHaveCSS("background-color", highlight);
  await grid.click();
  await expect(grid).not.toHaveCSS("background-color", highlight);
});

test("a floated tool window's help button is the size of its Close button", async ({ page }) => {
  await gotoApp(page); // the default window layout
  await loadData(page);
  await runPaletteCommand(page, "Curve fit…");
  // pressing the dock slot it is in floats it
  await page.getByRole("group", { name: "Curve fit placement" }).locator('[aria-pressed="true"]').click();
  const title = page.locator(".qzk-win-title:has(.qzk-wl-dock):has(.qz-card-help)");
  const help = title.locator(".qz-card-help");
  await expect(help).toBeVisible();
  for (const part of [help, title.locator(".qzk-win-close")]) {
    await expect(part).toHaveCSS("width", "24px");
    await expect(part).toHaveCSS("height", "24px");
  }
  await expect(help).toHaveCSS("margin", "0px");
  expect(await help.evaluate((e) => getComputedStyle(e, "::before").inset)).toBe("0px");
});
