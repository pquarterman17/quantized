// Drive the fit-model picker (workshops/modelpicker) the way a user does: open
// it, then click the model. `value` is the registry name (or "custom:<name>").

import { fireEvent, screen, waitFor } from "@testing-library/react";

export function modelPicker(label: string | RegExp = "Model"): HTMLElement {
  return screen.getByRole("combobox", { name: label });
}

/** The option for `value` in the open picker, or null. */
export function modelOption(value: string): HTMLElement | null {
  return document.querySelector<HTMLElement>(`[role="option"][data-value="${value}"]`);
}

export function openModelPicker(picker: HTMLElement = modelPicker()): void {
  if (picker.getAttribute("aria-expanded") !== "true") fireEvent.click(picker);
}

export function pickModel(value: string, picker: HTMLElement = modelPicker()): void {
  openModelPicker(picker);
  const option = modelOption(value);
  if (!option) throw new Error(`no model "${value}" in the picker`);
  fireEvent.click(option);
}

/** {@link pickModel} once the model list has arrived from the server. */
export async function chooseModel(value: string, label: string | RegExp = "Model"): Promise<void> {
  const picker = await screen.findByRole("combobox", { name: label });
  await waitFor(() => {
    openModelPicker(picker);
    if (!modelOption(value)) throw new Error(`no model "${value}" in the picker yet`);
  });
  fireEvent.click(modelOption(value)!);
}

/** Wait until the server's model list is in the picker, then close it again.
 *  `scope` picks the window when another one also has a field of that name. */
export async function modelsListed(value: string, label: string | RegExp = "Model", scope: Pick<typeof screen, "findByRole"> = screen): Promise<HTMLElement> {
  const picker = await scope.findByRole("combobox", { name: label });
  await waitFor(() => {
    openModelPicker(picker);
    if (!modelOption(value)) throw new Error(`no model "${value}" in the picker yet`);
  });
  fireEvent.click(picker);
  return picker;
}
