// The reflectometry workspace's shell as a scientist uses it, in the real app against the real backend: ONE film measured at four
// fields (one file, R1++ R1-- ... R4--), switch one field off, share the thickness, tie the magnetic SLD in groups, fit, undo, reset,
// save the project and open it again with the same numbers. The request that is sent is read off the wire and compared with what the
// screen shows. Windows layout only (the classic layout shows the same workspace in a Stage tab).

import { expect, test, type Browser, type Page, type Request } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { chooseFiles } from "../utils/fileChooser";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";
import { chooseRadiation, selectTab } from "../utils/reflWs";

const thickness = (page: Page) => page.getByLabel("Nickel thickness", { exact: true }).first();

async function openWorkspace(page: Page): Promise<void> {
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("pnr-four-fields.refl"), "text/plain");
  await waitForDatasetCount(page, 1);
  await runPaletteCommand(page, "Reflectometry workspace…");
  await expect(page.getByTestId("ws-r-plot")).toBeVisible();
}

async function tie(page: Page, n: number, target: string, expr: string): Promise<void> {
  await page.getByRole("button", { name: "Add constraint" }).click();
  const row = page.locator(".qzk-ws-constraint").nth(n);
  await row.getByLabel(/^Target of /).selectOption({ value: target });
  await row.getByLabel(/^Expression of /).fill(expr);
  await row.getByLabel(/^Expression of /).press("Enter");
}

const fittedRows = (page: Page) =>
  page.getByTestId("ws-param-row").evaluateAll((els) => els.map((el) => [el.querySelector("[role=rowheader]")?.getAttribute("title") ?? "", el.querySelectorAll("[role=cell]")[0]?.textContent ?? ""]));

async function reopen(page: Page, browser: Browser): Promise<Page> {
  await page.locator(".qzk-menubar").getByText("File", { exact: true }).click();
  const [saved] = await Promise.all([page.waitForEvent("download"), page.getByText("Save workspace as…", { exact: true }).click()]);
  const path = await saved.path();
  expect(path, "the .dwk download completed").toBeTruthy();
  const fresh = await (await browser.newContext()).newPage();
  await gotoApp(fresh);
  await fresh.locator(".qzk-menubar").getByText("File", { exact: true }).click();
  await chooseFiles(fresh, () => fresh.getByRole("menuitem", { name: "Open workspace (.dwk)…", exact: true }).click(), path!);
  await waitForDatasetCount(fresh, 1);
  await runPaletteCommand(fresh, "Reflectometry workspace…");
  await expect(fresh.getByTestId("ws-r-plot")).toBeVisible();
  return fresh;
}

test.describe("the shell: one film at four fields", () => {
  test.setTimeout(300_000);

  test("switch a field off, fit, undo, reset, save and reopen", async ({ page, browser }) => {
    const sent: { channels: { stack?: string; spin?: string }[]; parameters: { name: string; value: number; vary: boolean; tie?: string | null }[] }[] = [];
    page.on("request", (r: Request) => {
      if (r.method() === "POST" && r.url().endsWith("/api/reflectivity/fit/job")) sent.push(r.postDataJSON());
    });
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoApp(page);
    await openWorkspace(page);

    // The Data tab: the file's columns are four data sets of two cross sections, and the plots name them.
    await expect(page.getByRole("tab", { name: "Data" })).toHaveAttribute("aria-selected", "true");
    await expect(page.getByTestId("ws-data-set")).toHaveCount(4);
    await chooseRadiation(page, "Neutron");
    await selectTab(page, "Data");
    const chips = page.getByRole("group", { name: "Data sets" }).getByTestId("ws-plot-chip");
    await expect(chips).toHaveCount(4);
    await expect(chips.nth(3)).toContainText("R4");

    // Switch the fourth field off: it leaves the plots, and nothing of it is lost.
    await page.getByRole("switch", { name: "R4 on" }).click();
    await expect(chips).toHaveCount(3);
    await page.getByRole("switch", { name: "R4 on" }).click();
    await expect(chips).toHaveCount(4);
    await page.getByRole("switch", { name: "R4 on" }).click();
    await expect(chips).toHaveCount(3);

    // The Sample tab: one thickness for all the data, the magnetic SLD of the fields tied in two groups (1 T with 300 mT, 40 mT with 5 mT).
    await selectTab(page, "Sample");
    await page.getByRole("button", { name: "Nickel thickness fixed" }).first().click();
    await thickness(page).fill("190");
    await thickness(page).press("Enter");
    await tie(page, 0, "S2.L1.msld", "L1.msld");
    await tie(page, 1, "S4.L1.msld", "S3.L1.msld");

    // Fit: what is sent is what the screen shows.
    const before = await thickness(page).inputValue();
    await page.getByRole("button", { name: "Run fit", exact: true }).click();
    await expect(page.getByTestId("ws-status-chip")).toHaveAttribute("data-state", /good|poor|not-converged/, { timeout: 180_000 });
    expect(sent).toHaveLength(1);
    const req = sent[0];
    expect(req.channels, "six curves: the field that is off is not sent").toHaveLength(6);
    expect(req.channels.map((c) => c.stack ?? "S1")).toEqual(["S1", "S1", "S2", "S2", "S3", "S3"]);
    expect(req.parameters.some((p) => p.name.startsWith("S4."))).toBe(false);
    expect(req.parameters.find((p) => p.name === "L1.thickness")).toMatchObject({ value: Number(before), vary: true });
    expect(req.parameters.find((p) => p.name === "S2.L1.msld")?.tie).toBe("L1.msld");

    // The fit overwrote the values at once: the table holds the fitted thickness, and the chip carries its number.
    const rows = await fittedRows(page);
    const fitted = Number(rows.find(([name]) => name === "L1.thickness")?.[1]);
    expect(Number.isFinite(fitted)).toBe(true);
    expect(Number(await thickness(page).inputValue())).toBeCloseTo(fitted, 3);
    expect(Number(await thickness(page).inputValue())).not.toBe(Number(before));
    await expect(page.getByTestId("ws-chi")).toContainText(/reduced χ²/);

    // Undo goes back before the fit: the value, and with it the result.
    await page.locator(".qzk-wsw-head").getByRole("button", { name: "Undo", exact: true }).click();
    expect(await thickness(page).inputValue()).toBe(before);
    await expect(page.getByTestId("ws-param-row")).toHaveCount(0);
    await expect(page.getByTestId("ws-status-chip")).toHaveAttribute("data-state", "idle");

    // Fit again, then Reset: the values before the first fit, and Undo brings the fit back whole.
    await page.getByRole("button", { name: "Run fit", exact: true }).click();
    await expect(page.getByTestId("ws-status-chip")).toHaveAttribute("data-state", /good|poor|not-converged/, { timeout: 180_000 });
    const second = await fittedRows(page);
    await page.locator(".qzk-wsw-head").getByRole("button", { name: "Reset", exact: true }).click();
    expect(await thickness(page).inputValue()).toBe(before);
    await expect(page.getByTestId("ws-param-row")).toHaveCount(0);
    await page.locator(".qzk-wsw-head").getByRole("button", { name: "Undo", exact: true }).click();
    expect(Number(await thickness(page).inputValue())).toBeCloseTo(Number(second.find(([n]) => n === "L1.thickness")?.[1]), 3);
    await expect(page.getByTestId("ws-param-row").first()).toBeVisible();
    expect(await fittedRows(page)).toEqual(second);

    // Save the project and open it again: the saved fit has the same numbers.
    const fresh = await reopen(page, browser);
    await expect(fresh.getByTestId("ws-status-chip")).toHaveAttribute("data-state", /good|poor|not-converged/);
    expect(await fittedRows(fresh)).toEqual(second);
    await fresh.context().close();
  });
});
