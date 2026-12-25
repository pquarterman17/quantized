// "Save changes to <name>?" before unsaved work is closed or replaced: the
// installed app's window close (lib/closeGuard.ts), and New / Open / Open
// recent / Close project / a dropped project (lib/saveGuard.ts). A lazy chunk with its own root, mounted
// only while the question is up. Not in a DialogSurface: the shell brings the
// MAIN window forward to ask, so the question belongs there even when a
// pop-out was focused last.

import { useId, useRef } from "react";
import { createRoot } from "react-dom/client";

import { useEscapeSurface } from "../../lib/escapeStack";
import { Button } from "../primitives";
import { useDialogFocus } from "./useDialogFocus";

export type CloseChoice = "save" | "discard" | "cancel";

const MESSAGE = "There are changes that have not been saved to a file.";

export function UnsavedCloseDialog({ name, message = MESSAGE, onChoose }: { name: string | null; message?: string; onChoose: (c: CloseChoice) => void }) {
  const ref = useRef<HTMLDivElement | null>(null);
  const titleId = useId();
  const messageId = useId();
  useDialogFocus(ref, true);
  useEscapeSurface("modal", () => (onChoose("cancel"), true));
  return (
    <div className="qz-overlay-backdrop" onMouseDown={() => onChoose("cancel")}>
      <div
        className="qzk-glass qz-dialog"
        role="alertdialog"
        aria-labelledby={titleId}
        aria-describedby={messageId}
        ref={ref}
        tabIndex={-1}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <h2 id={titleId}>Save changes to {name ?? "this project"}?</h2>
        <p id={messageId}>{message}</p>
        <div className="qz-dialog-footer">
          <Button onClick={() => onChoose("discard")}>Don&apos;t save</Button>
          <span className="qz-dialog-footer-gap" aria-hidden="true" />
          <Button onClick={() => onChoose("cancel")}>Cancel</Button>
          <Button variant="primary" data-close-save autoFocus onClick={() => onChoose("save")}>
            Save
          </Button>
        </div>
      </div>
    </div>
  );
}

let cancelOpen: (() => void) | null = null;

/** Show the question. `focus` brings the keyboard back to it. A newer question
 *  answers one still on screen "Cancel", so two never stack. */
export function openUnsavedCloseDialog(name: string | null, message?: string): { choice: Promise<CloseChoice>; focus: () => void } {
  cancelOpen?.();
  const host = document.body.appendChild(document.createElement("div")); // own-document: main-only (the shell guards the main window)
  const root = createRoot(host);
  const choice = new Promise<CloseChoice>((resolve) => {
    const choose = (c: CloseChoice) => {
      cancelOpen = null;
      root.unmount();
      host.remove();
      resolve(c);
    };
    cancelOpen = () => void (host.isConnected && choose("cancel"));
    root.render(<UnsavedCloseDialog name={name} message={message} onChoose={choose} />);
  });
  return { choice, focus: () => host.querySelector<HTMLElement>("[data-close-save]")?.focus() };
}
