// Two magnetic domains in the reflectometry workspace, in a real browser against the real backend, in BOTH layouts.
// The fixture (fixtures/pnr-two-domain.refl, made by tools/make_pnr_two_domain_fixture.py) is a 260 A nickel film
// with 65 % of its area magnetised along the guide field and 35 % with 0.7 of that moment at 60 degrees from it, four
// cross sections, 4 % noise from a fixed seed. Journey: drop the file, bind, choose "a magnetic domain" for the second
// stack, see its three numbers (share, moment, angle) and no table of layers, free the angle, fit, find the angle, the
// moment and the share within their error bars of the truth with the chip saying a good fit, save the project, reopen
// it in a fresh browser and read the same numbers.

import { expect, test, type Browser, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { chooseFiles } from "../utils/fileChooser";
import { fixturePath } from "../utils/fixtures";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

const TRUTH = { thickness: 260, scale: 0.7, angle2: 60, share: 0.35 };

/** Free a value through its menu: the mark opens it, "Fit" fits it. */
async function fitValue(page: Page, label: string): Promise<void> {
  await page.getByRole("button", { name: `${label} fixed` }).first().click();
  await page.getByRole("group", { name: `How ${label} is fitted` }).getByRole("button", { name: "Fit", exact: true }).click();
}

async function setNumber(page: Page, label: string, v: string, scope?: ReturnType<Page["getByLabel"]>): Promise<void> {
  const box = (scope ?? page).getByLabel(label, { exact: true }).first();
  await box.fill(v);
  await box.press("Enter");
}

async function openWorkspace(page: Page): Promise<void> {
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("pnr-two-domain.refl"), "text/plain");
  await waitForDatasetCount(page, 1);
  await runPaletteCommand(page, "Reflectometry workspace…");
  await expect(page.getByTestId("ws-r-plot")).toBeVisible();
}

async function fitted(page: Page): Promise<Record<string, { value: number; error: number | null }>> {
  const rows = await page.getByTestId("ws-param-row").evaluateAll((els) =>
    els.map((el) => ({
      name: el.querySelector("[role=rowheader]")?.getAttribute("title") ?? "",
      cells: [...el.querySelectorAll("[role=cell]")].map((c) => c.textContent ?? ""),
    })),
  );
  const num = (s: string): number | null => (/^[-+0-9.e]+$/i.test(s.replace("± ", "").trim()) ? Number(s.replace("± ", "")) : null);
  return Object.fromEntries(rows.map((r) => [r.name, { value: Number(r.cells[0]), error: num(r.cells[1]) }]));
}

async function save(page: Page, browser: Browser, classic: boolean): Promise<Page> {
  await page.locator(".qzk-menubar").getByText("File", { exact: true }).click();
  const [saved] = await Promise.all([page.waitForEvent("download"), page.getByText("Save workspace as…", { exact: true }).click()]);
  const path = await saved.path();
  expect(path, "the .dwk download completed").toBeTruthy();
  const context = await browser.newContext();
  const fresh = await context.newPage();
  if (classic) await classicLayout(fresh);
  await gotoApp(fresh);
  await fresh.locator(".qzk-menubar").getByText("File", { exact: true }).click();
  await chooseFiles(fresh, () => fresh.getByRole("menuitem", { name: "Open workspace (.dwk)…", exact: true }).click(), path!);
  await waitForDatasetCount(fresh, 1);
  await runPaletteCommand(fresh, "Reflectometry workspace…");
  await expect(fresh.getByTestId("ws-r-plot")).toBeVisible();
  return fresh;
}

/** Nothing the workspace draws leaves its pane: every button and field of the model pane lies inside it. */
async function insidePane(page: Page, selector: string): Promise<void> {
  const out = await page.locator(selector).first().evaluate((pane) => {
    const box = pane.getBoundingClientRect();
    const bad: string[] = [];
    pane.querySelectorAll("button, input, select").forEach((el) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      const own = el.closest(".qzk-ws-tablewrap");
      const clip = own ? own.getBoundingClientRect() : box;
      if (r.left < clip.left - 1 || r.right > clip.right + 1) bad.push(`${el.getAttribute("aria-label") ?? el.tagName}: ${Math.round(r.left)}..${Math.round(r.right)} outside ${Math.round(clip.left)}..${Math.round(clip.right)}`);
    });
    return bad;
  });
  expect(out, "a control left its pane").toEqual([]);
}

for (const layout of ["windows", "classic"] as const) {
  test.describe(`two magnetic domains (${layout} layout)`, () => {
    test.setTimeout(300_000);
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: Number(process.env.QZ_W ?? 1360), height: Number(process.env.QZ_H ?? 900) });
      if (layout === "classic") await classicLayout(page);
      await gotoApp(page);
    });

    test("choose a magnetic domain, fit its moment, angle and share, save, reopen", async ({ page, browser }) => {
      await openWorkspace(page);
      await page.getByRole("radio", { name: "Neutron" }).click();
      await setNumber(page, "Nickel mSLD", "1");
      const dir = process.env.QZ_SHOTS ?? "";
      const shot = async (name: string): Promise<void> => {
        if (dir) await page.screenshot({ path: `${dir}/${layout}-${name}.png` });
      };

      // The choice sits beside the others, and the domain's ties show as the usual diamonds.
      const how = page.getByLabel("second stack starts as");
      await expect(how.locator("option")).toHaveText(["bare substrate", "a copy of the first stack", "a magnetic domain"]);
      await how.selectOption("domain");
      await shot("choice");
      await page.getByRole("checkbox", { name: /Second domain/ }).check();
      // The second domain is three numbers, not a table of layers: no row-by-row angles, no layer buttons.
      const domain = page.getByRole("group", { name: "Second domain", exact: true });
      await expect(domain).toBeVisible();
      await expect(page.getByLabel("Second stack layers", { exact: true })).toHaveCount(0);
      for (const label of ["Share of the area", "Moment, relative to the first domain", "Angle from the field (degrees)"]) await expect(domain.getByText(label, { exact: true })).toBeVisible();
      await expect(page.getByLabel("mix.fraction", { exact: true })).toHaveValue("0.25");
      await expect(page.getByLabel("mix.moment_scale", { exact: true })).toHaveValue("0.9");
      await expect(page.getByLabel("mix.moment_angle", { exact: true })).toHaveValue("90");
      await expect(page.getByRole("button", { name: "mix.fraction fitted" })).toBeVisible();
      await expect(page.getByRole("button", { name: "mix.moment_scale fitted" })).toBeVisible();
      await expect(page.getByRole("button", { name: "mix.moment_angle fixed" })).toBeVisible();
      await insidePane(page, ".qzk-wsw-left");

      // Free the first stack's thickness and magnetic SLD and the second domain's angle; its factor and share are free already.
      await setNumber(page, "Nickel thickness", "240");
      await fitValue(page, "Nickel thickness");
      await fitValue(page, "Nickel mSLD");
      await setNumber(page, "mix.moment_angle", "40");
      await fitValue(page, "mix.moment_angle");
      await setNumber(page, "mix.moment_scale", "0.5");
      await setNumber(page, "mix.fraction", "0.25");
      await shot("domain");
      await page.getByRole("button", { name: "Run fit", exact: true }).click();
      await expect(page.getByTestId("ws-status-chip")).toHaveAttribute("data-state", "good", { timeout: 150_000 });

      const first = await fitted(page);
      const angle = first["mix.moment_angle"];
      const scale = first["mix.moment_scale"];
      const share = first["mix.fraction"];
      expect(angle.error, "the second angle has an error bar").not.toBeNull();
      expect(scale.error, "the moment has an error bar").not.toBeNull();
      expect(share.error, "the share has an error bar").not.toBeNull();
      expect(Math.abs(scale.value - TRUTH.scale)).toBeLessThanOrEqual(2 * (scale.error as number) + 0.01);
      expect(Math.abs(angle.value - TRUTH.angle2)).toBeLessThanOrEqual(2 * (angle.error as number) + 0.5);
      expect(Math.abs(share.value - TRUTH.share)).toBeLessThanOrEqual(2 * (share.error as number) + 0.005);
      expect(Math.abs(first["L1.thickness"].value - TRUTH.thickness)).toBeLessThanOrEqual(3 * (first["L1.thickness"].error as number) + 1);

      // Both domains are drawn and keyed: four chips, two of them dashed, and the angle strip under the profile.
      const chips = page.getByTestId("ws-plot-chip");
      await expect(chips.filter({ hasText: /nuclear stack 1/ })).toBeVisible();
      await expect(chips.filter({ hasText: /magnetic stack 2/ })).toBeVisible();
      await expect(page.locator(".qzk-wsp-swatch-dash")).toHaveCount(2);
      await expect(page.getByTestId("ws-angle-plot")).toBeVisible();
      await page.waitForTimeout(400);
      await shot("fit");

      const fresh = await save(page, browser, layout === "classic");
      await expect(fresh.getByTestId("ws-status-chip")).toHaveAttribute("data-state", "good");
      expect(await fitted(fresh)).toEqual(first);
      await expect(fresh.getByTestId("ws-angle-plot")).toBeVisible();
      await expect(fresh.getByTestId("ws-plot-chip").filter({ hasText: /magnetic stack 2/ })).toBeVisible();
      await fresh.getByRole("button", { name: "Restore setup" }).click();
      await expect(fresh.getByRole("button", { name: "mix.moment_angle fitted" })).toBeVisible();
      await expect(fresh.getByRole("button", { name: "mix.moment_scale fitted" })).toBeVisible();
      await expect(fresh.getByLabel("Second stack layers", { exact: true })).toHaveCount(0);
      await insidePane(fresh, ".qzk-wsw-left");
      await fresh.context().close();
    });
  });
}
