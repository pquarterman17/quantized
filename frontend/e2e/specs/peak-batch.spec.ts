// Peak analyzer batch — a saved recipe run over three datasets against the
// REAL backend (PRIMARY_SOFTWARE_AUDIT_PLAN P2.4 slice 4): the client
// prepares each dataset (range, find, the recipe's stored per-peak shapes),
// ONE job on the queue fits them (POST /api/peaks/model-fit-batch, polled
// through /api/jobs), and the uncertainty/diagnostic table comes back.
//
// Fixtures (same generator as two-peaks.csv: Gaussian + Lorentzian on a
// 50 + (x - 30) background with a deterministic 1.5*sin(7.3x) ripple):
//   two-peaks.csv          Gaussian 36 deg + Lorentzian 44 deg
//   two-peaks-shifted.csv  Gaussian 36.5 deg (FWHM 0.5) + Lorentzian 43.6 deg
//   two-peaks-counts.csv   the same kind of pattern, but its Y column is
//                          "Counts", not "Intensity" — the batch matches
//                          columns by name, so it is an ERROR ROW and the
//                          other two still fit (failure isolation).
//   two-peaks-kcts.csv     the shifted pattern with its Y in kcts, not cts:
//                          the batch compares units too, so it is refused
//                          with the plain reason (not tabulated beside cts).

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

// Owner decision 2026-11-26: the window layout is now the default. This spec drives the CLASSIC layout
// (stage tabs, side-column tool windows), so it opts in explicitly and keeps its coverage.
test.beforeEach(async ({ page }) => {
  await classicLayout(page);
});

interface Ds { id: string; name: string; data: { metadata: Record<string, unknown> } }
interface Store { datasets: Ds[] }
const datasets = (page: Page) =>
  page.evaluate(() =>
    (window as unknown as { __qz: { useApp: { getState: () => Store } } }).__qz.useApp.getState().datasets.map((d) => ({
      id: d.id, name: d.name, peakBatch: d.data.metadata.peakBatch ?? null,
    })),
  );

// A saved v2 recipe: range 32..48, default find, model engine, peak 2 a
// Lorentzian (a stored per-peak shape the batch must carry to every dataset).
const RECIPE = {
  version: 2,
  name: "e2e batch",
  range: { lo: 32, hi: 48 },
  baseline: { method: "none", lam: 1e5, p: 0.01, radius: 50, order: 2 },
  find: { snr_threshold: 3, min_prominence: 0, max_peaks: 20 },
  model: { shape: "Gaussian", bgDegree: 1, linkMode: "None", constrain: false },
  report: { mode: "fit", regionWidth: 3 },
  fit: { engine: "model", shapes: [null, "lorentzian"], background: null, params: {}, shareFwhm: null, shareVary: {} },
};

test.describe("Peak analyzer batch", () => {
  test("runs a saved recipe over three datasets and tabulates centres ± errors, one bad dataset isolated", async ({ page }) => {
    test.setTimeout(90_000);
    await gotoApp(page);
    const lib = page.locator(".qzk-library");
    await dropFileOnto(page, lib, fixturePath("two-peaks.csv"));
    await waitForDatasetCount(page, 1);
    await dropFileOnto(page, lib, fixturePath("two-peaks-shifted.csv"));
    await waitForDatasetCount(page, 2);
    await dropFileOnto(page, lib, fixturePath("two-peaks-counts.csv"));
    await waitForDatasetCount(page, 3);
    await dropFileOnto(page, lib, fixturePath("two-peaks-kcts.csv"));
    await waitForDatasetCount(page, 4);

    // The wizard's channels come from the ACTIVE dataset: make it the first.
    const all = await datasets(page);
    const nameOf = (stem: string) => all.find((d) => new RegExp(`^${stem}(\\.csv)?$`).test(d.name))!.name;
    const first = all.find((d) => d.name === nameOf("two-peaks"))!;
    await page.evaluate((id) => {
      (window as unknown as { __qz: { useApp: { getState: () => { setActive: (id: string) => void } } } })
        .__qz.useApp.getState().setActive(id);
    }, first.id);
    await page.evaluate((r) => localStorage.setItem("qz.peakRecipes", JSON.stringify([r])), RECIPE);

    await runPaletteCommand(page, "Peak analyzer");
    const panel = page.locator(".qzk-win").filter({ has: page.getByText("Peak analyzer", { exact: true }) });
    await expect(panel).toBeVisible();
    await panel.getByRole("tab", { name: "Batch" }).click();
    await expect(panel.getByRole("combobox", { name: "batch recipe" })).toHaveValue("e2e batch");
    await expect(panel.getByText(/Fits X \/ Intensity/)).toBeVisible();
    await panel.getByRole("button", { name: "All", exact: true }).click();
    await panel.getByRole("button", { name: "Run batch" }).click();

    const status = panel.getByRole("status", { name: "batch status" });
    await expect(status).toContainText("done · fitted 2/4 datasets", { timeout: 45_000 });
    // WorkbenchProgress (#904): a <progress> bar whose "2/2" count is in its container.
    const bar = panel.getByLabel("batch progress");
    await expect(bar).toHaveAttribute("value", "2");
    await expect(bar).toHaveAttribute("max", "2");
    await expect(bar.locator("..")).toContainText("2/2");

    const table = panel.getByRole("table", { name: "batch results" });
    const rows = table.locator("tbody tr[data-status]"); // the reason of a failed one is its own full-width row (data-why)
    await expect(rows).toHaveCount(6);
    const statuses = await rows.evaluateAll((trs) => trs.map((tr) => tr.getAttribute("data-status")));
    expect(statuses.filter((s) => s === "converged")).toHaveLength(4);
    const rowsOf = (name: string) => rows.filter({ has: page.locator("td:first-child", { hasText: new RegExp(`^${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`) }) });
    const bad = rowsOf(nameOf("two-peaks-counts"));
    await expect(bad).toHaveAttribute("data-status", "error");
    // the reason has the table's full width in the row under it (data-why)
    await expect(table.locator("tr[data-why]").filter({ hasText: nameOf("two-peaks-counts") })).toContainText("needs Intensity (cts); this sheet has");
    // A kcts sheet is refused with the plain reason (unit compared), the others went on.
    const kcts = rowsOf(nameOf("two-peaks-kcts"));
    await expect(kcts).toHaveAttribute("data-status", "error");
    await expect(table.locator("tr[data-why]").filter({ hasText: nameOf("two-peaks-kcts") })).toContainText("needs Intensity (cts); this sheet has Intensity (kcts)");
    await test.info().attach("peak-batch-kcts-refused", { body: await panel.screenshot(), contentType: "image/png" });
    await expect(panel.getByLabel("Match columns by (batch worksheets)")).toHaveValue("name");

    // Recovered centres (± a real error) and the recipe's stored shapes.
    const centre = async (name: string, peak: number) => {
      const row = rowsOf(name).nth(peak);
      return {
        shape: await row.locator("td").nth(2).textContent(),
        text: (await row.locator("td").nth(4).textContent()) ?? "",
      };
    };
    const truth: [string, number, number, string][] = [
      [first.name, 0, 36, "Gaussian"], [first.name, 1, 44, "Lorentzian"],
      [nameOf("two-peaks-shifted"), 0, 36.5, "Gaussian"], [nameOf("two-peaks-shifted"), 1, 43.6, "Lorentzian"],
    ];
    for (const [name, k, c, shape] of truth) {
      const got = await centre(name, k);
      expect(got.shape).toBe(shape);
      expect(Math.abs(Number(got.text.split(" ")[0]) - c)).toBeLessThan(0.02);
      expect(got.text).toMatch(/± \d/);
    }

    // Unweighted fits: the objective is SSR, never χ².
    await expect(table.locator('[data-objective="SSR"]')).toHaveCount(4);
    await expect(table).not.toContainText("χ²");

    // Into the library as a derived table naming the recipe and every source.
    await panel.getByRole("button", { name: "Add as table" }).click();
    await waitForDatasetCount(page, 5);
    const added = (await datasets(page)).find((d) => d.peakBatch !== null)!;
    expect(added.name).toBe("Peak batch — e2e batch (4 datasets)");
    const prov = added.peakBatch as { recipeName: string; matchBy: string; sources: { name: string }[] };
    expect(prov.recipeName).toBe("e2e batch");
    expect(prov.matchBy).toBe("name");
    expect(prov.sources.map((s) => s.name).sort()).toEqual(all.map((d) => d.name).sort());
  });
});
