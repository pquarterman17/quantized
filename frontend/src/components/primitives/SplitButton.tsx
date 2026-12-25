// A primary action plus a menu of its alternatives (plan 2.3).

import clsx from "clsx";

import { Button, type ButtonProps } from "./ButtonSelect";
import type { ContextMenuItem } from "../overlays/ContextMenuLazy";
import { MenuButton } from "./MenuButton";

export interface SplitButtonProps extends ButtonProps {
  items: ContextMenuItem[];
  /** Accessible name and tooltip of the arrow half, e.g. "Export options". */
  menuLabel: string;
}

export function SplitButton({ items, menuLabel, className, children, ...rest }: SplitButtonProps) {
  const { variant, size, disabled, disabledReason, loading } = rest;
  return (
    <span className={clsx("qz-split", className)}>
      <Button {...rest}>{children}</Button>
      <MenuButton
        items={items}
        menuLabel={menuLabel}
        aria-label={menuLabel}
        data-tip={menuLabel}
        {...{ variant, size, disabledReason }}
        // Busy blocks both halves: the alternatives would start the same job.
        disabled={loading ? true : disabled}
      />
    </span>
  );
}
