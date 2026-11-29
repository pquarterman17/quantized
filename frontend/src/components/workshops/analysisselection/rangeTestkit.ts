// Test helpers for a tool's subset range section, driven the way a user drives it (the section's own boxes).
import { fireEvent, screen, waitFor } from "@testing-library/react";
import { expect } from "vitest";

/** Open the tool's range section and type a worksheet ROW range (1-based, ends included). */
export async function typeRowRange(toolId: string, from: number, to: number): Promise<void> {
  const header = await screen.findByTestId(`${toolId}-range`);
  if (header.getAttribute("aria-expanded") !== "true") fireEvent.click(header);
  fireEvent.change(screen.getByLabelText("Row from"), { target: { value: String(from) } });
  fireEvent.change(screen.getByLabelText("Row to"), { target: { value: String(to) } });
  await waitFor(() => expect(header.textContent).toContain(from === to ? `row ${from}` : `rows ${from} – ${to}`));
}
