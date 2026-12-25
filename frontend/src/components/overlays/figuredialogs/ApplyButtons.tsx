// The figure popups' footer: [Apply] …… [Cancel] [OK], drawn by the shared
// DialogFooter (GUI redesign 5.3, owner decision 5). Apply writes and keeps
// the popup open; OK writes and closes; Cancel closes and keeps what was
// already applied (only edits since the last Apply are dropped).

import { createContext, useContext } from "react";
import { createPortal } from "react-dom";
import { Button } from "../../primitives/ButtonSelect";
import { DialogFooter } from "../../primitives/DialogFooter";

/** The popup frame's footer (`FigureDialogs`): the buttons render THERE, below the scrolling body, so they are always in view.
 *  `undefined` = no frame (a popup mounted alone): the buttons stay where the popup put them; `null` = the footer is not mounted yet. */
export const FooterSlot = createContext<HTMLElement | null | undefined>(undefined);

/** The reason shown when a number field of the popup holds something it cannot use (the field itself is marked). */
export const BAD_FIELD = "Correct the marked field first.";

export default function ApplyButtons({
  onOk, onApply, onCancel, disabledReason,
}: { onOk: () => void; onApply: () => void; onCancel: () => void; /** Why the draft cannot be written: OK and Apply are blocked and say so. */ disabledReason?: string | false }) {
  const slot = useContext(FooterSlot);
  if (slot === null) return null;
  const buttons = (
    <DialogFooter
      tertiary={<Button type="button" onClick={onApply} disabledReason={disabledReason}>Apply</Button>}
      onCancel={onCancel}
      confirmLabel="OK"
      onConfirm={onOk}
      disabledReason={disabledReason}
    />
  );
  return slot ? createPortal(buttons, slot) : buttons;
}
