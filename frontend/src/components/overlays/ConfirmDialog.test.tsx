import { act, fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

// The dialog BODY, rendered directly: since bundle diet slice 8 it is a lazy
// chunk behind the thin `ConfirmDialog.tsx` gate, and these are unit tests of
// what the dialog DOES once open (focus, Enter/Escape, repeat guard), which
// the body owns outright. The gate itself -- that nothing loads until an ask,
// that an ask mounts this body, and what a failed load does -- is pinned in
// `lazyDialogSeams.test.tsx`; the integration files (dialogFocus.a11y,
// stackedDialogEscape, ToolWindow, CalcOnlyApp) still mount the real gate.
import ConfirmDialog from "./ConfirmDialogBody";
import { askConfirm } from "./ConfirmDialog";

/** Open the dialog inside act() so its state update + effect (key listener) flush. */
function open(...args: Parameters<typeof askConfirm>): Promise<boolean> {
  let p!: Promise<boolean>;
  act(() => {
    p = askConfirm(...args);
  });
  return p;
}

describe("ConfirmDialog / askConfirm", () => {
  it("renders nothing until asked", () => {
    const { container } = render(<ConfirmDialog />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows title + message and resolves true when the confirm button is clicked", async () => {
    render(<ConfirmDialog />);
    const result = open("Remove everything?", "gone forever", "Remove all", true);
    expect(screen.getByText("Remove everything?")).toBeInTheDocument();
    expect(screen.getByText("gone forever")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Remove all" }));
    await expect(result).resolves.toBe(true);
    expect(screen.queryByText("Remove everything?")).not.toBeInTheDocument(); // closed
  });

  it("resolves false on Cancel", async () => {
    render(<ConfirmDialog />);
    const result = open("Sure?");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await expect(result).resolves.toBe(false);
  });

  it("resolves false on Escape and true on Enter", async () => {
    render(<ConfirmDialog />);
    const cancelled = open("Sure?");
    fireEvent.keyDown(window, { key: "Escape" });
    await expect(cancelled).resolves.toBe(false);

    const confirmed = open("Sure?");
    fireEvent.keyDown(window, { key: "Enter" });
    await expect(confirmed).resolves.toBe(true);
  });

  it("resolves false when the backdrop is clicked", async () => {
    const { container } = render(<ConfirmDialog />);
    const result = open("Sure?");
    fireEvent.mouseDown(container.querySelector(".qz-overlay-backdrop")!);
    await expect(result).resolves.toBe(false);
  });
  // GUI_INTERACTION #17 — destructive actions are visually separated.
  it("separates a DESTRUCTIVE confirm from Cancel", async () => {
    const { container } = render(<ConfirmDialog />);
    const result = open("Delete it?", "gone forever", "Delete", true);
    expect(container.querySelector(".qz-dialog-footer .qz-danger")).not.toBeNull();
    const row = [...container.querySelector(".qz-dialog-footer")!.children].map((c) => c.getAttribute("data-testid") ?? c.textContent);
    expect(row).toEqual(["Cancel", "destructive-gap", "Delete"]); // the gap is between them, not before both
    fireEvent.keyDown(window, { key: "Escape" });
    await expect(result).resolves.toBe(false);
  });

  it("does NOT separate a non-destructive confirm (ordinary primary row)", async () => {
    const { container } = render(<ConfirmDialog />);
    const result = open("Proceed?", "", "OK");
    expect(container.querySelector(".qz-dialog-footer .qz-primary")).not.toBeNull();
    expect(container.querySelector(".qz-danger")).toBeNull();
    expect(screen.queryByTestId("destructive-gap")).toBeNull();
    fireEvent.keyDown(window, { key: "Escape" });
    await expect(result).resolves.toBe(false);
  });
});

describe("safety for irreversible confirms (P3.5 review)", () => {
  it("ignores an auto-REPEAT Enter, so a held key cannot confirm blind", async () => {
    // The key listener mounts in an effect AFTER the dialog renders. A user
    // who opened this by holding Enter on the triggering button would have the
    // next auto-repeat land here as a confirm, before reading the question —
    // on a delete that cannot be undone, the whole safeguard bypassed.
    // (Non-danger here: a DANGER confirm ignores off-button Enter entirely —
    // see the P2.5 test below — so it could not show the repeat guard.)
    const answer = askConfirm("Delete it?", "This cannot be undone.", "Delete", false);
    render(<ConfirmDialog />);
    await screen.findByText("Delete it?");

    fireEvent.keyDown(window, { key: "Enter", repeat: true });
    expect(screen.getByText("Delete it?")).toBeInTheDocument(); // still open

    fireEvent.keyDown(window, { key: "Enter" }); // a deliberate press still works
    expect(await answer).toBe(true);
  });

  it("P2.5: Enter off the buttons never confirms a DANGER dialog; the danger button itself still does", async () => {
    const answer = askConfirm("Join: units differ", "Key units differ.", "Create despite unit mismatch", true);
    render(<ConfirmDialog />);
    await screen.findByText("Join: units differ");

    // Focus moved off the buttons (onto the message / dialog body).
    fireEvent.keyDown(screen.getByText("Key units differ."), { key: "Enter", bubbles: true });
    fireEvent.keyDown(window, { key: "Enter" });
    expect(screen.getByText("Join: units differ")).toBeInTheDocument(); // still open

    fireEvent.click(screen.getByRole("button", { name: "Create despite unit mismatch" }));
    expect(await answer).toBe(true);
  });

  it("Enter on the focused Cancel button CANCELS — it does not confirm", async () => {
    // Moving focus to Cancel made Enter-on-Cancel the natural keyboard
    // gesture. A window-level handler that treats Enter as "confirm"
    // regardless of focus therefore turns the safest control in the dialog
    // into the destructive one — strictly worse than not moving focus at all.
    const answer = open("Delete it?", "This cannot be undone.", "Delete", true);
    render(<ConfirmDialog />);
    const cancel = await screen.findByRole("button", { name: "Cancel" });
    act(() => cancel.focus());

    fireEvent.keyDown(cancel, { key: "Enter", bubbles: true });
    // The native activation of the focused button is what should decide.
    fireEvent.click(cancel);
    expect(await answer).toBe(false);
  });

  it("announces itself as a dialog and moves focus to the SAFE button", async () => {
    // Without a role the backdrop is just a div, and focus stays on the button
    // behind it — a screen-reader user is never taken to the question.
    const answer = askConfirm("Delete it?", "This cannot be undone.", "Delete", true);
    render(<ConfirmDialog />);

    const dialog = await screen.findByRole("alertdialog");
    // NOT `aria-modal` — it hid the app's live regions from assistive tech for
    // as long as this dialog was open (R12). Modality is the background
    // `inert` in lib/modalInert.ts now; modalInert.test.tsx pins that.
    expect(dialog).not.toHaveAttribute("aria-modal");
    expect(dialog).toHaveAccessibleName("Delete it?");
    expect(dialog).toHaveAccessibleDescription("This cannot be undone.");
    // Cancel, not the destructive button: a stray Space/Enter must dismiss.
    expect(document.activeElement).toHaveTextContent("Cancel");

    fireEvent.keyDown(window, { key: "Escape" });
    expect(await answer).toBe(false);
  });

  it("gives focus BACK to whatever opened it when it closes", async () => {
    // Moving focus into the dialog without ever restoring it left every caller
    // dropping focus to <body> on close: cancel a delete and you are dumped
    // out of the list you were working in. The move-in and the give-back are
    // one feature; shipping only the first half was the regression.
    render(
      <>
        <button type="button">Open it</button>
        <ConfirmDialog />
      </>,
    );
    const trigger = screen.getByRole("button", { name: "Open it" });
    trigger.focus();
    expect(document.activeElement).toBe(trigger);

    const answer = askConfirm("Delete it?", "This cannot be undone.", "Delete", true);
    await screen.findByRole("alertdialog");
    expect(document.activeElement).not.toBe(trigger); // the dialog took it

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(await answer).toBe(false);
    expect(document.activeElement, "focus was dropped to <body> on close").toBe(trigger);
  });

  it("a menu-launched confirm hands focus back to the menu's own trigger when its item is gone (UX10 P2-2)", async () => {
    const { rerender } = render(
      <>
        <button key="f" type="button">File</button>
        <button key="r" type="button">Remove all</button>
        <ConfirmDialog key="c" />
      </>,
    );
    const trigger = screen.getByRole("button", { name: "File" });
    const item = screen.getByRole("button", { name: "Remove all" }) as HTMLElement & { qzMenuReturn?: HTMLElement };
    item.qzMenuReturn = trigger; // what ContextMenu stamps on an item
    item.focus();
    const answer = askConfirm("Remove everything?", "", "Remove all", true);
    await screen.findByRole("alertdialog");
    rerender(<><button key="f" type="button">File</button><ConfirmDialog key="c" /></>); // the menu unmounted with its item
    expect(item.isConnected).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(await answer).toBe(false);
    expect(document.activeElement).toBe(trigger);
  });

  it("does not reach for a trigger the confirmed action removed", async () => {
    // Confirming a destructive action usually destroys the very control that
    // opened the dialog, so the restore runs against a detached node.
    //
    // I previously wrote this off as unfalsifiable, on the grounds that
    // focusing a detached node is a silent no-op. That confused the EFFECT
    // with the CALL: the effect is unobservable, the call is not. Spying on
    // the detached node separates `if (isConnected) focus()` from a bare
    // `focus()` cleanly, so the guard is testable after all and no longer has
    // to be taken on trust.
    const { rerender } = render(
      <>
        <button type="button">Open it</button>
        <ConfirmDialog />
      </>,
    );
    const trigger = screen.getByRole("button", { name: "Open it" });
    trigger.focus();
    const focusSpy = vi.spyOn(trigger, "focus");

    const answer = askConfirm("Delete it?", "", "Delete", true);
    await screen.findByRole("alertdialog");

    rerender(<><ConfirmDialog /></>); // the trigger goes away, as a real delete would
    expect(trigger.isConnected).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Delete" }));

    expect(await answer).toBe(true);
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(focusSpy, "restore chased a detached node").not.toHaveBeenCalled();
    focusSpy.mockRestore();
  });
});
