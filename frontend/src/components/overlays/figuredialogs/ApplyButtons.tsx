// OK / Cancel / Apply, in Origin's order (plan item 44). Apply writes and keeps
// the popup open; OK writes and closes; Cancel closes and keeps what was
// already applied (only edits since the last Apply are dropped).

import { createContext, useContext } from "react";
import { createPortal } from "react-dom";
import { Button } from "../../primitives/ButtonSelect";

/** The popup frame's footer (`FigureDialogs`): the buttons render THERE, below the scrolling body, so they are always in view.
 *  `undefined` = no frame (a popup mounted alone): the buttons stay where the popup put them; `null` = the footer is not mounted yet. */
export const FooterSlot = createContext<HTMLElement | null | undefined>(undefined);

export default function ApplyButtons({
  onOk, onApply, onCancel, disabled, describedBy,
}: { onOk: () => void; onApply: () => void; onCancel: () => void; disabled?: boolean; describedBy?: string }) {
  const slot = useContext(FooterSlot);
  if (slot === null) return null;
  const buttons = (
    <span style={{ display: "flex", gap: 6 }}>
      <Button type="button" variant="primary" onClick={onOk} disabled={disabled} aria-describedby={describedBy}>OK</Button>
      <Button type="button" onClick={onCancel}>Cancel</Button>
      <Button type="button" onClick={onApply} disabled={disabled} aria-describedby={describedBy}>Apply</Button>
    </span>
  );
  return slot ? createPortal(buttons, slot) : buttons;
}
