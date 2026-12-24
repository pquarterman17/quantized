// A button that opens a menu of alternatives (plan 2.3: replaces cycle
// buttons). Uses the app's one menu component through its public props.

import { useState, type MouseEvent } from "react";

import ContextMenu, { type ContextMenuItem } from "../overlays/ContextMenuLazy";
import { Button, type ButtonProps } from "./ButtonSelect";

export interface MenuButtonProps extends Omit<ButtonProps, "onClick"> {
  items: ContextMenuItem[];
  /** Accessible name of the menu (default: the button's). */
  menuLabel?: string;
}


export function MenuButton({ items, menuLabel, children, ...rest }: MenuButtonProps) {
  const [at, setAt] = useState<{ x: number; y: number; from: HTMLElement } | null>(null);
  const toggle = (e: MouseEvent<HTMLButtonElement>) => {
    const from = e.currentTarget;
    const r = from.getBoundingClientRect();
    setAt((open) => (open ? null : { x: r.left, y: r.bottom + 4, from }));
  };
  return (
    <>
      <Button aria-haspopup="menu" aria-expanded={at !== null} {...rest} onClick={toggle}>
        {children}
        <span aria-hidden="true">▾</span>
      </Button>
      {at && (
        <ContextMenu
          x={at.x}
          y={at.y}
          items={items}
          returnFocus={at.from}
          ariaLabel={menuLabel ?? rest["aria-label"] ?? (typeof children === "string" ? children : "Options")}
          onClose={() => setAt(null)}
        />
      )}
    </>
  );
}
