// A dialog's button row (plan 2.4): tertiary actions on the left, then a
// right-aligned cluster with the safe action first and the one primary action
// last. A destructive action stands alone at the far right, apart from Cancel.

import type { ReactNode } from "react";

import { Button } from "./ButtonSelect";

export interface DialogFooterProps {
  confirmLabel: ReactNode;
  onConfirm: () => void;
  /** Omit for a dismiss-only dialog. */
  onCancel?: () => void;
  cancelLabel?: ReactNode;
  /** The confirm destroys something: the destructive variant, never default-focused. */
  destructive?: boolean;
  disabledReason?: string | null | false;
  loading?: boolean;
  /** Reset to defaults, Help. */
  tertiary?: ReactNode;
  /** A second action, between Cancel and the primary one. */
  secondary?: ReactNode;
}

export function DialogFooter(p: DialogFooterProps) {
  return (
    <div className="qz-dialog-footer">
      {p.tertiary}
      {!p.destructive && <span className="qz-dialog-footer-gap" aria-hidden="true" />}
      {p.onCancel && (
        <Button type="button" onClick={p.onCancel}>
          {p.cancelLabel ?? "Cancel"}
        </Button>
      )}
      {p.secondary}
      {/* A destructive confirm keeps the flexible gap BETWEEN Cancel and the action (GUI_INTERACTION #17). */}
      {p.destructive && <span className="qz-dialog-footer-gap" data-testid="destructive-gap" aria-hidden="true" />}
      <Button
        type="button"
        variant={p.destructive ? "danger" : "primary"}
        disabledReason={p.disabledReason}
        loading={p.loading}
        onClick={p.onConfirm}
      >
        {p.confirmLabel}
      </Button>
    </div>
  );
}
