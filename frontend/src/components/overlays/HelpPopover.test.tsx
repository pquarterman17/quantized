import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { helpBeside } from "../../lib/helpBeside";
import { useHelp } from "../../store/help";
import { staticDialogIssues } from "../../test/dialogA11y";
import { pressEscape } from "../../test/pressEscape";
import { closeFloating } from "./floating";
import HelpPopover from "./HelpPopover";

beforeEach(() => useHelp.getState().closeHelp());
afterEach(async () => {
  await act(async () => closeFloating());
  document.body.replaceChildren();
});

function anchor(): HTMLButtonElement {
  const b = document.body.appendChild(document.createElement("button"));
  b.textContent = "?";
  b.focus();
  return b;
}

describe("HelpPopover", () => {
  it("shows the topic beside the control, takes focus and passes the dialog basics", () => {
    render(<HelpPopover anchor={anchor()} topic="Curve fit" onClose={() => undefined} />);
    const box = screen.getByRole("dialog", { name: "Help: Curve fit" });
    expect(box).toHaveFocus();
    expect(box.textContent).toMatch(/Curve fit/i);
    expect(staticDialogIssues(box)).toEqual([]);
  });

  it("Escape closes it and gives focus back to the ? button", async () => {
    const b = anchor();
    await act(async () => {
      helpBeside(b, "Curve fit");
    });
    await screen.findByRole("dialog", { name: "Help: Curve fit" });
    await act(() => pressEscape());
    await expect.poll(() => screen.queryByRole("dialog")).toBeNull();
    expect(b).toHaveFocus();
  });

  it("Full help opens the Help dialog on the same topic", async () => {
    const b = anchor();
    await act(async () => {
      helpBeside(b, "Curve fit");
    });
    await act(async () => {
      fireEvent.click(await screen.findByRole("button", { name: "Full help" }));
    });
    expect(useHelp.getState()).toMatchObject({ open: true, query: "Curve fit" });
  });

  it("a click outside closes it", async () => {
    await act(async () => {
      helpBeside(anchor(), "Curve fit");
    });
    await screen.findByRole("dialog");
    fireEvent.pointerDown(document.body);
    await expect.poll(() => screen.queryByRole("dialog")).toBeNull();
  });
});
