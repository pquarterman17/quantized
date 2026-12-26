// The reflectometry workspace's tabs, for the specs. The workspace opens on its Data tab; most specs were written for the model
// and the results and start on the Sample tab (set in the browser's storage before the app loads, as a returning user's choice is).

import { expect, type Page } from "@playwright/test";

export type WsTab = "Data" | "Sample";

/** Make the workspace open on the Sample tab in this page (call before `gotoApp`). */
export async function sampleTabFirst(page: Page): Promise<void> {
  await page.addInitScript(() => {
    if (!localStorage.getItem("qz.reflWsLayout")) localStorage.setItem("qz.reflWsLayout", JSON.stringify({ tab: "sample", width: 620, folded: false }));
  });
}

export async function selectTab(page: Page, tab: WsTab): Promise<void> {
  const t = page.getByRole("tab", { name: tab, exact: true });
  await t.click();
  await expect(t).toHaveAttribute("aria-selected", "true");
}

/** The radiation is a switch for all data, on the Data tab: choose it and come back to the tab the spec was on. */
export async function chooseRadiation(page: Page, radiation: "X-ray" | "Neutron"): Promise<void> {
  await selectTab(page, "Data");
  await page.getByRole("radio", { name: radiation, exact: true }).click();
  await selectTab(page, "Sample");
}

/** Open every data set card that is closed, so its cross sections are on the page. */
export async function openDataSets(page: Page): Promise<void> {
  await selectTab(page, "Data");
  await expect(page.getByTestId("ws-data-set").first()).toBeVisible(); // a count read before the cards are there says "none closed"
  const closed = page.getByRole("button", { name: /^Open / });
  while ((await closed.count()) > 0) await closed.first().click();
}

/** The spin pickers of the cross sections, in order, on the Data tab. */
export const crossSectionSpins = (page: Page) => page.getByTestId("ws-cross-section").locator("select");

/** The cross sections' spins, in order, as the Data tab shows them; leaves the workspace on the Sample tab. */
export async function expectSpins(page: Page, spins: string[]): Promise<void> {
  await openDataSets(page);
  await expect(crossSectionSpins(page)).toHaveCount(spins.length);
  for (const [i, spin] of spins.entries()) await expect(crossSectionSpins(page).nth(i)).toHaveValue(spin);
  await selectTab(page, "Sample");
}

/** Move cross section `index` (0-based, in the order the Data tab lists them) to a data set of its own; ends on the Sample tab. */
export async function splitOffCrossSection(page: Page, index: number): Promise<void> {
  await openDataSets(page);
  await page.getByRole("button", { name: "More", exact: true }).first().click();
  await page.getByLabel(/ belongs to$/).nth(index).selectOption("new");
  await selectTab(page, "Sample");
}

/** Fit another library file instead of the bound one: add it as a data set, then take the first data set away; ends on the Sample tab. */
export async function replaceData(page: Page, file: string): Promise<void> {
  await selectTab(page, "Data");
  await page.getByRole("button", { name: "Add Data set", exact: true }).click();
  await page.getByRole("menuitem", { name: new RegExp(`^${file.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) }).click();
  await expect(page.getByTestId("ws-data-set")).toHaveCount(2);
  await page.getByTestId("ws-data-set").first().getByRole("button", { name: /^More/ }).click();
  await page.getByRole("button", { name: /^Remove / }).first().click();
  await expect(page.getByTestId("ws-data-set")).toHaveCount(1);
  await selectTab(page, "Sample");
}

/** The fit's parameter list, messages and uncertainty sit behind the last-fit line's "Details": open them (once). */
export async function openDetails(page: Page): Promise<void> {
  const button = page.getByTestId("ws-results").getByRole("button", { name: "Details", exact: true });
  if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();
}

/** Free a value for the fit: tick the box before its number. */
export async function fitValue(page: Page, label: string): Promise<void> {
  await page.getByRole("checkbox", { name: `Fit ${label}`, exact: true }).first().check();
}

export interface FitCapture {
  request: { name: string; value: number; vary: boolean; tie?: string | null }[];
  nFree: number;
  reduced: number;
  values: Map<string, { value: number; stderr: number | null }>;
}

/** Run the fit and hand back what was sent and what the engine answered (its own free count, objective and values). */
export async function runCaptured(page: Page): Promise<FitCapture> {
  let request: FitCapture["request"] = [];
  let result = null as { n_free: number; reduced_chi2: number; parameters: { name: string; value: number; stderr: number | null }[] } | null;
  const onReq = (r: { url(): string; method(): string; postData(): string | null }): void => {
    if (r.method() === "POST" && r.url().endsWith("/api/reflectivity/fit/job")) request = (JSON.parse(r.postData() ?? "{}") as { parameters: FitCapture["request"] }).parameters;
  };
  const onRes = async (r: import("@playwright/test").Response): Promise<void> => {
    if (!/\/api\/jobs\/[^/]+\/result$/.test(r.url()) || r.request().method() !== "GET") return;
    try {
      const j = (await r.json()) as { result?: NonNullable<typeof result> };
      if (j.result) result = j.result;
    } catch {
      /* not a job answer */
    }
  };
  page.on("request", onReq);
  page.on("response", onRes);
  await page.getByRole("button", { name: "Run fit", exact: true }).click();
  await expect(page.getByTestId("ws-status-chip")).toHaveAttribute("data-state", /good|poor|not-converged/, { timeout: 180_000 });
  // The screen has the answer before this runner has read its body (onRes is not awaited by anyone): wait for the answer.
  await expect.poll(() => result, { message: "the engine's answer", timeout: 30_000 }).toBeTruthy();
  page.off("request", onReq);
  page.off("response", onRes);
  const r = result as unknown as NonNullable<typeof result>;
  expect(r, "the engine's answer").toBeTruthy();
  return { request, nFree: r.n_free, reduced: r.reduced_chi2, values: new Map(r.parameters.map((p) => [p.name, { value: p.value, stderr: p.stderr }])) };
}

/** What the old value menu did, with today's controls: the box before the number says fitted or fixed, the sharing choice stands on
 *  the value's line under the selected layer (data-set values: on the card's line). `option` still reads like the old menu's words. */
export async function chooseIn(page: Page, cell: string, option: string | RegExp): Promise<void> {
  const text = typeof option === "string" ? option : option.source;
  const box = page.getByRole("checkbox", { name: `Fit ${cell}`, exact: true }).first();
  const wantFixed = /^\^?Fixed/.test(text);
  if (wantFixed) {
    if (await box.isChecked()) await box.uncheck();
    return;
  }
  if (!(await box.isChecked())) await box.check();
  const word = /separate/.test(text) ? "separate" : /groups/.test(text) ? "groups" : "shared";
  if (/^\^?Fit\$?$/.test(text)) return;
  const pick = page.getByLabel(`Sharing of ${cell}`, { exact: true });
  if (word === "shared" && !/R\d/.test(cell) && (await page.getByRole("group", { name: "Show values for" }).count()) === 0) return;
  if (!(await pick.isVisible())) {
    // Select the layer the cell belongs to (its name is the cell's first words), which opens its lines.
    const words = cell.split(" ");
    for (let n = words.length - 1; n >= 1 && !(await pick.isVisible()); n--) {
      const name = page.getByLabel(`Name of ${words.slice(0, n).join(" ")}`, { exact: true });
      if (await name.count()) await name.first().click();
    }
  }
  await pick.selectOption(word);
}

/** Add a layer after Nickel and give it a name and numbers (the neutron oxide of the layer-check data); ends with it selected. */
export async function addOxideAfterNickel(page: Page, name: string, thickness: number, sld: number, roughness: number): Promise<void> {
  await page.getByTestId("ws-strip-layer").filter({ hasText: "Nickel" }).first().click();
  await page.getByRole("button", { name: "Add layer", exact: true }).click();
  await page.getByRole("menuitem", { name: "Layer", exact: true }).click();
  const box = page.getByLabel("Name of New layer", { exact: true });
  await box.fill(name);
  for (const [field, value] of [["thickness", thickness], ["SLD", sld], ["roughness", roughness]] as const) {
    const cell = page.getByLabel(`${name} ${field}`, { exact: true });
    await cell.fill(String(value));
    await cell.press("Enter");
  }
  await page.getByLabel(`Name of ${name}`, { exact: true }).click();
}

/** Tick the box before a value (it is fitted from now on). */
export async function fitIt(page: Page, label: string): Promise<void> {
  await page.getByRole("checkbox", { name: `Fit ${label}`, exact: true }).check();
}
