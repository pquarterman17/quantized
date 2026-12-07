// Test helpers for the icon dropdown (`components/primitives/IconSelect.tsx`): open it and take an option by its value.
import { fireEvent, screen, within } from "@testing-library/react";

/** The dropdown button named `label` (its `data-value` is the current choice). */
export const iconSelect = (label: string): HTMLElement => screen.getByRole("combobox", { name: label });

/** Open the dropdown named `label` and click the option whose value is `value`. */
export function pickIcon(label: string, value: string): void {
  fireEvent.click(iconSelect(label));
  const opt = within(screen.getByRole("listbox", { name: label })).getAllByRole("option").find((o) => o.getAttribute("data-value") === value);
  if (!opt) throw new Error(`no option ${value} in ${label}`);
  fireEvent.click(opt);
}
