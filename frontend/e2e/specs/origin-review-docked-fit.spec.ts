// The docked Origin migration review (WORKBENCH gap audit 2.3) at the narrowest width a user can dock it:
// 320 px at the left edge. Walking it in the built app found the review's per-graph buttons and the
// source-issue buttons wider than the window, clipped at its edge. jsdom has no layout, so this is the only
// place the overflow can be measured: every control and every line of text of the review must sit inside the
// window's own box.
//
// Seeds the store the way an import leaves it (no corpus file is read here).

import { pickInWindow } from "../utils/actionBar";
import { expect, test, type Page } from "@playwright/test";

import { gotoApp } from "../utils/harness";

async function seed(page: Page): Promise<void> {
  await page.evaluate(() => {
    const useApp = (window as unknown as { __qz: { useApp: { setState: (state: object) => void } } }).__qz.useApp;
    const book = "Book_with_a_rather_long_name_1";
    const fig = (id: string, name: string, datasetId: string | null) => ({
      id, stem: "proj", siblingIds: ["d1"], datasetId,
      figure: {
        name, x_from: 0, x_to: 1, x_log: false, y_from: 0, y_to: 1, y_log: false, n_curves: 1, annotations: [],
        curves: [{ book: datasetId ? "Book1" : book, x: "", y: "B" }],
        fidelity: { status: "exact", recovered: [], omissions: [] },
      },
    });
    useApp.setState({
      datasets: [{ id: "d1", name: "Book1", data: { time: [1, 2], values: [[3], [4]], labels: ["Y"], units: [""], metadata: { origin_book: "Book1", origin_column_names: ["B"] } } }],
      originFidelity: [{
        id: "proj", stem: "proj", siblingIds: ["d1"],
        manifest: { version: 1, container: "opj", status: "best_effort", graph_records_total: 2, graph_records_actionable: 2, graph_records_filtered: 0, omissions: [], filtered_figures: [] },
      }],
      originFigures: [fig("bad", "A graph whose source book is missing", null), fig("good", "Recovered graph", "d1")],
      originFidelitySectionExpanded: true,
    });
  });
}

test("a review docked at 320 px keeps every control and line of text inside its window", async ({ page }) => {
  await gotoApp(page);
  await seed(page);
  await page.locator(".qzk-lib-group[aria-label='Origin import fidelity'] summary").first().click();
  await page.getByRole("button", { name: /Review import/ }).click();
  const frame = page.locator("[data-wl-window='tool:origin-review'], [data-tool-window='origin-review']");
  await expect(frame.getByRole("heading", { name: "proj" })).toBeVisible();
  await pickInWindow(frame, "Dock left");
  const docked = page.locator("[data-wl-window='tool:origin-review']");
  await expect(docked).toBeVisible();
  await page.getByRole("button", { name: "All graphs (2)" }).click();

  const box = await docked.boundingBox();
  expect(box?.width).toBeLessThan(400);
  const outside = await docked.evaluate((el) => {
    const edge = el.getBoundingClientRect();
    const out: string[] = [];
    for (const e of el.querySelectorAll("button, h1, h3, p, li, .qz-badge")) {
      const r = e.getBoundingClientRect();
      if (r.width && (r.right > edge.right + 1 || r.left < edge.left - 1)) out.push(`${e.tagName} ${(e.textContent ?? "").trim().slice(0, 50)} right=${Math.round(r.right)} edge=${Math.round(edge.right)}`);
    }
    return out;
  });
  expect(outside).toEqual([]);
});
