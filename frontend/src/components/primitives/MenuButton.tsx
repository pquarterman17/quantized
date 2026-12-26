// A button that opens a menu of alternatives (plan 2.3: replaces cycle
// buttons). Uses the app's one menu component through its public props.

import { useRef, useState, type KeyboardEvent, type MouseEvent } from "react";

import ContextMenu, { type ContextMenuItem } from "../overlays/ContextMenuLazy";
import { Button, type ButtonProps } from "./ButtonSelect";
import Icon from "../../lib/Icon";
import { CHEVRON_DOWN } from "../../lib/glyphPaths";

export interface MenuButtonProps extends Omit<ButtonProps, "onClick"> {
  items: ContextMenuItem[];
  /** Accessible name of the menu (default: the button's). */
  menuLabel?: string;
}


export function MenuButton({ items, menuLabel, children, ...rest }: MenuButtonProps) {
  const [at, setAt] = useState<{ x: number; y: number; from: HTMLElement } | null>(null);
  const blocked = rest.disabled || rest.loading || (!!rest.disabledReason && rest.disabled !== false);
  // The menu closes itself on a mousedown outside it, the trigger included: the click that follows must not reopen it.
  const wasOpen = useRef(false);
  const open = (from: HTMLButtonElement) => {
    const r = from.getBoundingClientRect();
    setAt({ x: r.left, y: r.bottom + 4, from });
  };
  const toggle = (e: MouseEvent<HTMLButtonElement>) => {
    if (at || wasOpen.current) setAt(null);
    else open(e.currentTarget);
    wasOpen.current = false;
  };
  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    wasOpen.current = false;
    rest.onKeyDown?.(e);
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    open(e.currentTarget);
  };
  return (
    <>
      <Button
        aria-haspopup="menu"
        aria-expanded={at !== null}
        {...rest}
        onMouseDown={(e) => {
          wasOpen.current = at !== null;
          rest.onMouseDown?.(e);
        }}
        onKeyDown={blocked ? rest.onKeyDown : onKeyDown}
        onClick={toggle}
      >
        {children}
        <span className="qzk-caret" aria-hidden="true"><Icon d={CHEVRON_DOWN} /></span>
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
