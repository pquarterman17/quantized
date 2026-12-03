// E-c3: real-browser proof that a large Library stays usable in Tiles —
// bounded DOM under REAL geometry (not the jsdom fallbacks), live-measured
// window movement on scroll, keyboard navigation across the window
// boundary, and the unchanged Escape/reveal contract.

import { expect, test } from "@playwright/test";

import { classicLayout, gotoApp } from "../utils/harness";

// Owner decision 2026-11-26: the window layout is now the default. This spec drives the CLASSIC layout
// (stage tabs, side-column tool windows), so it opts in explicitly and keeps its coverage.
test.beforeEach(async ({ page }) => {
  await classicLayout(page);
});

const TILE_COUNT = 400;

const seedLargeLibrary = (page: import("@playwright/test").Page): Promise<void> =>
  page.evaluate((count) => {
    const { useApp } = (window as unknown as {
      __qz: { useApp: { setState: (s: object) => void; getState: () => { setActive: (id: string) => void } } };
    }).__qz;
    useApp.setState({
      workbooks: [{ id: "w1", name: "Big run" }],
      datasets: Array.from({ length: count }, (_, i) => ({
        id: `d${i}`,
        workbookId: "w1",
        name: `run-${String(i).padStart(3, "0")}.csv`,
        data: { time: [0, 1], values: [[i], [i + 1]], labels: ["signal"], units: ["V"], metadata: {} },
      })),
      librarySelection: { kind: "workbook", id: "w1" },
    });
  }, TILE_COUNT);

test("a 400-item Tiles view is windowed, scrolls live, and keyboard-navigates across the boundary @core", async ({ page }) => {
  await gotoApp(page);
  await seedLargeLibrary(page);

  await page.getByRole("button", { name: "Tiles" }).click();
  const workspace = page.getByLabel("Library workspace");
  await expect(workspace).toBeVisible();
  await expect(page.getByText(`${TILE_COUNT} items`)).toBeVisible();

  // Bounded DOM under real measured geometry.
  const tiles = page.locator("[data-library-tile]");
  const renderedBefore = await tiles.count();
  expect(renderedBefore).toBeGreaterThan(0);
  expect(renderedBefore).toBeLessThan(120); // window + overscan, never O(items)

  // Scrolling moves the window: the first rendered tile changes.
  const firstBefore = await tiles.first().getAttribute("data-library-tile");
  await workspace.evaluate((el) => { el.scrollTop = el.scrollHeight / 2; });
  await expect
    .poll(async () => tiles.first().getAttribute("data-library-tile"))
    .not.toBe(firstBefore);

  // Keyboard crosses the rendered-window boundary by model index: focus the
  // LAST rendered tile and ArrowRight — the next model item must scroll in
  // and take focus even though it wasn't in the DOM.
  await workspace.evaluate((el) => { el.scrollTop = 0; });
  await expect.poll(async () => tiles.first().getAttribute("data-library-tile")).toBe("worksheet:d0");
  const lastKey = await tiles.last().getAttribute("data-library-tile");
  const lastIndex = Number(lastKey!.replace("worksheet:d", ""));
  await tiles.last().focus();
  await page.keyboard.press("ArrowRight");
  await expect
    .poll(async () => page.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.libraryTile))
    .toBe(`worksheet:d${lastIndex + 1}`);

  // Escape still returns to the plot AND performs the canonical reveal for
  // the current selection ("Show in Library" contract). The `revealTarget`
  // FIELD is transient — the sidebar tree consumes it and clears it — so
  // the real-browser assertion is the reveal's observable EFFECT: the
  // selected workbook's tree row ends up holding focus.
  await page.keyboard.press("Escape");
  await expect(workspace).toHaveCount(0);
  await expect(page.locator(".qzk-stage-cell")).toBeVisible();
  await expect
    .poll(async () =>
      page.evaluate(() => (document.activeElement as HTMLElement | null)?.getAttribute("data-lib-row")),
    )
    .toBe("workbook:w1"); // the seeded librarySelection, revealed in the tree
});

// The switch clips its corners (overflow: hidden), so as a flex child it may shrink to nothing: a Library list taller
// than the panel squeezed Tree / Tiles / Details to a 2 px line and no click could reach them.
test("the Tree / Tiles / Details switch keeps its height over a list taller than the panel @core", async ({ page }) => {
  await gotoApp(page);
  await page.evaluate(() => {
    const { useApp } = (window as unknown as { __qz: { useApp: { setState: (s: object) => void } } }).__qz;
    const n = 120;
    useApp.setState({
      workbooks: Array.from({ length: n }, (_, i) => ({ id: `w${i}`, name: `Book${i}` })),
      datasets: Array.from({ length: n }, (_, i) => ({
        id: `d${i}`, workbookId: `w${i}`, name: `run-${i}.csv`,
        data: { time: [0, 1], values: [[i], [i + 1]], labels: ["signal"], units: ["V"], metadata: {} },
      })),
    });
  });
  await expect(page.getByText("run-0.csv", { exact: true }).first()).toBeVisible();
  const panel = page.locator(".qzk-library");
  expect(await panel.evaluate((el) => el.scrollHeight > el.clientHeight)).toBe(true); // the list does overflow
  expect((await page.locator(".qzk-lib-view-switch").boundingBox())!.height).toBeGreaterThan(15);
  await page.getByRole("button", { name: "Details", exact: true }).click();
  await expect(page.locator(".qzk-details-table")).toBeVisible();

  // A windowed table's spacer row must not widen the column count: the rows fill the panel, and a click in the middle
  // of one reaches it.
  const row = page.locator("tr[data-lib-row='worksheet:d3']");
  const [rowBox, tableBox] = [(await row.boundingBox())!, (await page.locator(".qzk-details-table").boundingBox())!];
  expect(rowBox.width).toBeGreaterThan(tableBox.width * 0.95);
  expect((await row.locator("td").first().boundingBox())!.width).toBeGreaterThan(tableBox.width * 0.4);
  await row.click();
  await expect(row).toHaveAttribute("aria-selected", "true");
});

// The placeholder icon's 32 px rule also matched the kind badge: "Origin figure" stood as a banner over every preview.
test("an Origin page is one tile: its whole saved picture, with a small kind badge @core", async ({ page }) => {
  await gotoApp(page);
  await page.evaluate(() => {
    const { useApp } = (window as unknown as { __qz: { useApp: { setState: (s: object) => void } } }).__qz;
    const canvas = document.createElement("canvas");
    canvas.width = 80;
    canvas.height = 60;
    const saved = { format: "png", mime: "image/png", width: 80, height: 60, sha256: "a".repeat(64), data: canvas.toDataURL("image/png").split(",")[1], confidence: "exact_page" };
    const layer = (n: number) => ({
      id: `p4-${n}`, stem: "proj", datasetId: "d0", siblingIds: ["d0"],
      figure: { name: "Graph4", layer: n, x_from: 0, x_to: 1, x_log: false, y_from: 0, y_to: 1, y_log: false, n_curves: 1, annotations: [], curves: [{ book: "BookA", x: "A", y: "B" }], saved_preview: saved },
    });
    useApp.setState({
      workbooks: [{ id: "w0", name: "BookA", originBook: "BookA" }],
      datasets: [{ id: "d0", workbookId: "w0", name: "BookA:S", data: { time: [0, 1], values: [[1], [2]], labels: ["y"], units: [""], metadata: { origin_book: "BookA" } } }],
      originFigures: [layer(1), layer(2), layer(3)],
      librarySelection: { kind: "workbook", id: "w0" },
    });
  });
  await page.getByRole("button", { name: "Tiles" }).click();
  const tile = page.locator("[data-library-tile^='origin-figure:']");
  await expect(tile).toHaveCount(1);
  await expect(tile).toContainText("3 layers");
  const picture = tile.getByAltText("Saved Origin preview of Graph4");
  await expect(picture).toHaveCSS("object-fit", "contain");
  const [frame, shown] = [(await tile.locator(".qzk-artifact-preview").boundingBox())!, (await picture.boundingBox())!];
  expect(shown.height).toBeLessThanOrEqual(frame.height + 1); // a taller box is clipped, whatever its object-fit says
  const badge = (await tile.locator(".qzk-preview-badge").boundingBox())!;
  expect(badge.height).toBeLessThan(24);
  expect(badge.width).toBeLessThan(shown.width / 2);
});
