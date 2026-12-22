import type { Page } from "@playwright/test";

/** The fit's parameter list, messages and uncertainty sit behind the last-fit line's "Details": open them (once). */
export async function openDetails(page: Page): Promise<void> {
  const button = page.getByTestId("ws-results").getByRole("button", { name: "Details", exact: true });
  if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();
}

/** Free a value through its menu: the mark opens it, "Fit" fits it (a film with one data set). */
export async function fitValue(page: Page, label: string): Promise<void> {
  await page.getByRole("button", { name: `${label} fixed` }).first().click();
  await page.getByRole("group", { name: `How ${label} is fitted` }).getByRole("button", { name: "Fit", exact: true }).click();
}
