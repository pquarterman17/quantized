// One row of <ContextMenu>: the leading check / radio gutter, the label, a
// disabled row's reason (a muted second line, or the list's banner when many
// rows share it), and the shortcut chord or flyout arrow at the right.

import { useId } from "react";

import { CHECK, CHEVRON_RIGHT, DOT } from "../../lib/glyphPaths";
import Icon from "../primitives/Icon";
import { fixFor, offerFix, type DisabledFix } from "../../store/disabledFix";
import type { ContextMenuItem } from "./contextMenuTypes";

type Row = Extract<ContextMenuItem, { label: string }>;
type Leaf = Extract<ContextMenuItem, { run: () => void }>;

/** `aria-keyshortcuts` from a display label ("Ctrl+Shift+Z" -> "Control+Shift+Z"); undefined for Mac glyphs. */
function keyShortcutsOf(label?: string): string | undefined {
  return label && /^[A-Za-z0-9+]+$/.test(label) ? label.replace(/^Del$/, "Delete").replace(/^Ctrl\b/, "Control").replace(/\+Ctrl\b/, "+Control") : undefined;
}

/** A menu list with one link row per fixable reason its disabled rows give, so
 *  the link is reachable with the arrow keys. */
export function withFixRows(items: ContextMenuItem[]): ContextMenuItem[] {
  const fixes = new Map<string, DisabledFix>();
  for (const it of items) {
    const fix = "label" in it && it.disabled ? fixFor(it.title) : null;
    if (fix) fixes.set(fix.label, fix);
  }
  return fixes.size ? [...items, { separator: true }, ...fixes.values()] : items;
}

/** How many disabled rows must share a reason before the list says it once, at its top. */
const BANNER_MIN = 3;

/** The reason most of this list's disabled rows share, if enough of them do. */
export function bannerReason(items: ContextMenuItem[]): string | undefined {
  const count = new Map<string, number>();
  for (const it of items) if ("label" in it && it.disabled && it.title) count.set(it.title, (count.get(it.title) ?? 0) + 1);
  const [reason, n] = [...count].sort((a, b) => b[1] - a[1])[0] ?? [undefined, 0];
  return n >= BANNER_MIN ? reason : undefined;
}

interface Props {
  item: Row;
  /** The list has at least one check or radio row, so every row keeps the gutter. */
  gutter: boolean;
  banner?: { reason: string; id: string };
  /** Id of the header that names this radio row's group ("X axis scale"). */
  group?: string;
  buttonRef: (el: HTMLButtonElement | null) => void;
  /** Flyout rows: whether theirs is open. */
  expanded?: boolean;
  onActivate: (e: React.MouseEvent<HTMLButtonElement>) => void;
  onMouseEnter?: React.MouseEventHandler<HTMLButtonElement>;
}

export default function ContextMenuRow({ item, gutter, banner, group, buttonRef, expanded, onActivate, onMouseEnter }: Props) {
  const id = useId();
  const sub = "submenu" in item;
  const leaf = sub ? undefined : (item as Leaf);
  const state = leaf?.checked;
  // A row whose label already is the reason does not repeat it.
  const reason = item.disabled && !(item.title && item.label.includes(item.title)) ? item.title : undefined;
  const inBanner = reason !== undefined && reason === banner?.reason;
  const role = state === undefined ? "menuitem" : leaf?.radio ? "menuitemradio" : "menuitemcheckbox";
  return (
    <button
      type="button"
      ref={buttonRef}
      className={`qzk-menu-item${sub ? " qzk-ctx-hassub" : ""}${leaf?.danger ? " danger" : ""}`}
      title={item.title}
      role={role}
      aria-checked={state}
      aria-haspopup={sub ? "true" : undefined}
      aria-expanded={sub ? expanded : undefined}
      aria-disabled={item.disabled || undefined}
      aria-labelledby={reason ? `${id}l` : undefined}
      aria-describedby={[group, reason ? (inBanner ? banner!.id : `${id}r`) : undefined].filter(Boolean).join(" ") || undefined}
      aria-keyshortcuts={keyShortcutsOf(leaf?.shortcutLabel)}
      onMouseEnter={onMouseEnter}
      onClick={(e) => {
        // A disabled row is focusable and never silent: activating it says why.
        if (item.disabled) {
          offerFix(reason, true);
          return;
        }
        onActivate(e);
      }}
    >
      {gutter && (
        <span className="qzk-ctx-gutter" aria-hidden="true">
          {state && <Icon d={leaf?.radio ? DOT : CHECK} solid={leaf?.radio} />}
        </span>
      )}
      <span className="qzk-ctx-text">
        <span className="qzk-ctx-label" id={reason ? `${id}l` : undefined}>
          {leaf?.icon && <span className="qzk-menu-icon" aria-hidden="true">{leaf.icon}</span>}
          {item.label}
        </span>
        {reason && !inBanner && (
          <span className="qzk-ctx-reason" id={`${id}r`}>
            {reason}
          </span>
        )}
      </span>
      {leaf?.shortcutLabel && (
        <span className="qz-shortcut" aria-hidden="true">
          {leaf.shortcutLabel}
        </span>
      )}
      {sub && (
        <span className="qzk-ctx-arrow" aria-hidden="true">
          <Icon d={CHEVRON_RIGHT} />
        </span>
      )}
    </button>
  );
}
