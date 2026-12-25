// Drive the fit-model picker: open the button named `label` inside `scope`,
// then click the model. `value` is the registry name (or "custom:<name>").

import type { Locator } from "@playwright/test";

export async function pickModel(scope: Locator, value: string, label = "Model"): Promise<void> {
  await scope.getByRole("combobox", { name: label, exact: true }).click();
  await scope.page().locator(`[role="option"][data-value="${value}"]`).click();
}
