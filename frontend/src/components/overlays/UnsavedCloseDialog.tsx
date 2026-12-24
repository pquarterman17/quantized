// "Save changes to <name>?" when the installed app's window is closed with
// unsaved work (lib/closeGuard.ts). A lazy chunk with its own root, mounted
// only while the question is up. Not in a DialogSurface: the shell brings the
// MAIN window forward to ask, so the question belongs there even when a
// pop-out was focused last.

import { useId, useRef } from "react";
import { createRoot } from "react-dom/client";

import { useEscapeSurface } from "../../lib/escapeStack";
import { Button } from "../primitives";
import { useDialogFocus } from "./useDialogFocus";

export type CloseChoice = "save" | "discard" | "cancel";

export function UnsavedCloseDialog({ name, onChoose }: { name: string | null; onChoose: (c: CloseChoice) => void }) {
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
        <h2 id={titleId}>Save changes to {name ?? "this workspace"}?</h2>
        <p id={messageId}>There are changes that have not been saved to a file.</p>
        <div className="qz-btn-row">
          <Button onClick={() => onChoose("discard")}>Don&apos;t save</Button>
          <Button onClick={() => onChoose("cancel")}>Cancel</Button>
          <Button variant="primary" data-close-save autoFocus onClick={() => onChoose("save")}>
            Save
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Show the question. `focus` brings the keyboard back to it. */
export function openUnsavedCloseDialog(name: string | null): { choice: Promise<CloseChoice>; focus: () => void } {
  const host = document.body.appendChild(document.createElement("div")); // own-document: main-only (asked about the main window closing)
  const root = createRoot(host);
  const choice = new Promise<CloseChoice>((resolve) => {
    const choose = (c: CloseChoice) => {
      root.unmount();
      host.remove();
      resolve(c);
    };
    root.render(<UnsavedCloseDialog name={name} onChoose={choose} />);
  });
  return { choice, focus: () => host.querySelector<HTMLElement>("[data-close-save]")?.focus() };
}
