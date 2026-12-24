// A dialog's button row (plan 2.4): tertiary actions on the left, then a
// right-aligned cluster with the safe action first and the one primary (or
// destructive) action last.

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
}

export function DialogFooter(p: DialogFooterProps) {
  return (
    <div className="qz-dialog-footer">
      {p.tertiary}
      <span className="qz-dialog-footer-gap" data-testid={p.destructive ? "destructive-gap" : undefined} aria-hidden="true" />
      {p.onCancel && (
        <Button type="button" onClick={p.onCancel}>
          {p.cancelLabel ?? "Cancel"}
        </Button>
      )}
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
