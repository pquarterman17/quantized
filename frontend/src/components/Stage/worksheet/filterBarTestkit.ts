// Drives the worksheet's filter bar the way a person does: open "Add condition" (a drawn plus, then "condition"), pick the column and the test, type the value(s),
// press the button of the home the condition gets (view only, or plots, fits and statistics).

import { fireEvent, screen } from "@testing-library/react";

export type Home = "view" | "saved";

export function addCondition(col: string, value: string, op = ">", home: Home = "view", upper?: string): void {
  fireEvent.click(screen.getByRole("button", { name: "Add condition" }));
  fireEvent.change(screen.getByLabelText("filter column"), { target: { value: col } });
  fireEvent.change(screen.getByLabelText("filter operator"), { target: { value: op } });
  if (value !== "") fireEvent.change(screen.getByLabelText("filter value"), { target: { value } });
  if (upper !== undefined) fireEvent.change(screen.getByLabelText("filter value upper"), { target: { value: upper } });
  fireEvent.click(screen.getByRole("button", { name: home === "view" ? "Add (view only)" : "Add and use in plots and fits" }));
}
