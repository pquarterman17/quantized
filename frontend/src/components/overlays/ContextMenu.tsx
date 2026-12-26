// A lightweight right-click context menu. The host tracks `{x,y}` open state and
// renders <ContextMenu> at the cursor; the menu portals to <body> (so panel
// overflow can't clip it), clamps itself into the viewport, and closes on
// outside-click, Escape, scroll, resize, or after an item runs. Styling reuses
// the menubar popup tokens (`.qzk-menu-pop` / `.qzk-menu-item`). This is the
// parity surface for the MATLAB GUI's six uicontextmenus.
//
// Item variants (all backward-compatible — a flat `{label,run}`/`{separator}`
// list still renders exactly as before; types live in ./contextMenuTypes):
//   { separator }            — a divider rule
//   { header }               — a non-interactive section label
//   { swatches }             — a compact horizontal colour-swatch row
//   { label, run }           — a normal action
//   { ..., checked, radio? } — a check or radio row (leading gutter)
//   { label, submenu }       — a nested flyout (opens on hover to the right;
//                              rendered as a DOM child so the root's
//                              outside-click guard still contains it)
//
// Flyout positioning is ANCHORED (position:absolute against the hovered row),
// never viewport-fixed: `.qzk-menu-pop`'s `backdrop-filter` makes every popup a
// containing block for fixed descendants (CSS spec), so viewport coords inside
// a menu silently re-resolve against the popup box — the 2026-07-11 bug where
// scale flyouts opened "way off" and closed before the pointer could reach
// them. Row-anchoring is immune; a layout effect only FLIPS the side / shifts
// vertically when the flyout would overflow the viewport.
// Stacking: root 2100 / flyout 2101, above InteractionHints (1200) and .qz-tip (2000, platform.css); see ContextMenu.test.tsx's stacking test.
// GUI_INTERACTION #8: keyboard-complete — `role="menu"`/`menuitem`/
// `menuitemcheckbox` + `aria-disabled`; ArrowUp/Down cycle (wrapping),
// Home/End jump, a letter type-ahead-jumps; ArrowRight opens a submenu +
// focuses its first item, ArrowLeft collapses back to the trigger. A disabled
// item is `aria-disabled` (focusable; its `title` is the reason, drawn under the label and
// toasted on activation). Tab closes the menu. Hover opens are delayed and aimed (useSubmenuHover). Menus
// are named (`ariaLabel`) and a too-tall root scrolls at a 22 px row floor. Enter/
// Space are mostly FREE (real `<button>`s already fire `onClick`) — the
// index math for the rest lives in lib/menuKeyboardNav.ts (pure, unit-
// tested). Esc closes ONE level (flyout, then the menu) and returns
// focus to whatever was focused when the menu opened. The FIRST menuitem
// takes focus on open (the container is `display: contents`, which cannot be
// focused in a real browser, so jsdom tests must assert on activeElement). Swatch grids stay mouse-first
// (like a native colour picker); a hover-opened submenu doesn't steal focus.
//
// Loading (bundle diet slice 26): the startup hosts (menu bar, plot window
// title buttons, plot stage menus, legend, plot toolbar) render this through
// ./ContextMenuLazy.tsx, which loads it on demand and is warmed when the menu
// bar mounts. Lazy panels import it directly.

import { useEffect, useEffectEvent, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { edgeFocusableIndex, nextFocusableIndex, typeaheadIndex } from "../../lib/menuKeyboardNav";
import { focusedDoc } from "../../lib/focusedDoc";
import { ownerDoc, ownerWin } from "../../lib/ownDocument";
import { scrollClosesMenu } from "./menuScroll";
import { FlyoutBox, MenuDoc, PopupBox } from "./ContextMenuBoxes";
import ContextMenuRow, { bannerReason, withFixRows } from "./ContextMenuRow";
import { useSubmenuHover } from "./useSubmenuHover";
import { appendContextHelp, type ContextMenuHelp } from "./contextMenuHelp";
import type { ContextMenuItem } from "./contextMenuTypes";

export type { ContextMenuItem, Swatch } from "./contextMenuTypes";

interface Props {
  x: number;
  y: number;
  items: ContextMenuItem[];
  onClose: () => void;
  /** Optional one-line Help footer (see ./contextMenuHelp). */
  help?: ContextMenuHelp;
  onNavigateRoot?: (direction: -1 | 1) => void;
  returnFocus?: HTMLElement | null;
  /** Presses inside this element are not "outside": the menu bar passes its titles, so a second click toggles. */
  owner?: HTMLElement | null;
  /** Put the keyboard on the last item on open (ArrowUp on a menu title). */
  startAtEnd?: boolean;
  /** Accessible name of the root `role="menu"` (the menu bar passes "File", "Edit", ...). */
  ariaLabel?: string;
}

type MenuReturnItem = HTMLElement & { qzMenuReturn?: HTMLElement };

interface MenuListProps {
  items: ContextMenuItem[];
  onClose: () => void;
  /** A NEWLY MOUNTED list focuses its own first item when true: the root
   *  always (a `display: contents` container cannot take focus, so the first
   *  menuitem does), a submenu on an explicit open (ArrowRight/click/Enter),
   *  never for a hover-preview open. */
  autoFocusFirst?: boolean;
  startAtEnd?: boolean;
  /** Submenu-only: ArrowLeft calls this to close the flyout and refocus the
   *  item that opened it. Absent at the root (nothing further out). */
  onCollapse?: () => void;
  onNavigateRoot?: (direction: -1 | 1) => void;
  /** Where focus goes back to if a dialog launched by an item closes. */
  returnTo?: HTMLElement | null;
  /** Accessible name of this `role="menu"` (N13). */
  label: string;
}

/** Renders one item list (root or a submenu). Owns which submenu is currently
 *  hovered/opened. `onClose` closes the WHOLE menu after any leaf action runs. */
function MenuList({ items: given, onClose, autoFocusFirst = false, startAtEnd = false, onCollapse, onNavigateRoot, returnTo, label }: MenuListProps) {
  const items = withFixRows(given);
  const hover = useSubmenuHover(), { openSub } = hover;
  const bannerId = useId();
  const reason = bannerReason(items);
  const banner = reason === undefined ? undefined : { reason, id: bannerId };
  let headerId: string | undefined;
  // Rows are keyed by label and occurrence (two radio groups repeat labels), never by index: a row arriving
  // above (a late-registered command) must not remount an open flyout or the focused row.
  const seen = new Map<string, number>();
  const keyOf = (label: string) => {
    const n = seen.get(label) ?? 0;
    seen.set(label, n + 1);
    return `${label}#${n}`;
  };
  const gutter = items.some((it) => "checked" in it && it.checked !== undefined);
  const itemRefs = useRef<Record<number, HTMLButtonElement | null>>({});
  const containerRef = useRef<HTMLDivElement>(null);

  // The index-arithmetic (which item is next for Up/Down/Home/End/type-ahead)
  // is pure and lives in lib/menuKeyboardNav.ts; this is just the DOM glue —
  // "which item currently HAS focus" and "move focus to index i".
  const focusAt = (i: number | null) => {
    if (i != null) itemRefs.current[i]?.focus();
  };
  const curFocused = (): number =>
    Object.keys(itemRefs.current)
      .map(Number)
      .find((k) => itemRefs.current[k] === ownerDoc(itemRefs.current[k]).activeElement) ?? -1;

  // On mount, and when a hover-previewed submenu is then opened on purpose;
  // any other re-render must not re-steal focus.
  const focusFirst = useEffectEvent(() => focusAt(edgeFocusableIndex(items, startAtEnd ? "end" : "start")));
  useLayoutEffect(() => {
    if (autoFocusFirst) focusFirst();
  }, [autoFocusFirst]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    // A submenu owns its roving keys: they bubble through the parent list's own handler, which would
    // move focus back to ITS items (UX pass 5 m2).
    const keep = () => {
      e.preventDefault();
      if (onCollapse) e.stopPropagation();
    };
    hover.hold();
    switch (e.key) {
      case "Escape":
        // One level at a time; at the root with no flyout the document listener closes the menu.
        if (openSub || onCollapse) {
          e.preventDefault();
          e.stopPropagation();
          if (openSub) {
            itemRefs.current[items.findIndex((it) => "label" in it && it.label === openSub.row)]?.focus();
            hover.close();
          } else onCollapse!();
        }
        return;
      case "Tab":
        // Hand focus back first, so the browser's own Tab moves on from the menu's opener.
        e.stopPropagation();
        returnTo?.focus();
        onClose();
        return;
      case "ArrowDown":
        keep();
        focusAt(nextFocusableIndex(items, curFocused(), 1));
        return;
      case "ArrowUp":
        keep();
        focusAt(nextFocusableIndex(items, curFocused(), -1));
        return;
      case "Home":
        keep();
        focusAt(edgeFocusableIndex(items, "start"));
        return;
      case "End":
        keep();
        focusAt(edgeFocusableIndex(items, "end"));
        return;
      case "ArrowRight": {
        const idx = curFocused();
        const it = idx >= 0 ? items[idx] : undefined;
        if (it && "submenu" in it && !it.disabled) {
          e.preventDefault();
          e.stopPropagation();
          hover.open(it.label);
        } else if (onNavigateRoot) {
          e.preventDefault();
          e.stopPropagation();
          onNavigateRoot(1);
        }
        return;
      }
      case "ArrowLeft":
        if (onCollapse) {
          e.preventDefault();
          e.stopPropagation();
          onCollapse();
        } else if (onNavigateRoot) {
          e.preventDefault();
          e.stopPropagation();
          onNavigateRoot(-1);
        }
        return;
      default:
        if (e.key.length === 1 && /[a-z0-9]/i.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
          if (onCollapse) e.stopPropagation();
          focusAt(typeaheadIndex(items, curFocused(), e.key));
        }
    }
  };

  return (
    <div
      ref={containerRef}
      role="menu"
      aria-label={label}
      tabIndex={-1}
      style={{ display: "contents" }}
      onKeyDown={onKeyDown}
      onMouseMove={(e) => {
        e.stopPropagation(); // a flyout's moves are its own list's
        hover.move(e);
      }}
      // Off the menu altogether nothing is pending: what is open stays open.
      onMouseLeave={hover.hold}
    >
      {banner && (
        <div className="qzk-ctx-banner" id={banner.id} role="presentation">
          {banner.reason}
        </div>
      )}
      {items.map((it, i) => {
        if ("header" in it) headerId = `${bannerId}h${i}`;
        else if ("separator" in it) headerId = undefined;
        const group = "radio" in it && it.radio ? headerId : undefined; // the header a radio row answers to
        if ("separator" in it) return <div key={`sep-${i}`} className="qzk-ctx-sep" role="separator" />;
        if ("header" in it)
          return (
            <div key={`h-${i}`} id={headerId} className="qzk-ctx-header" role="presentation">
              {it.header}
            </div>
          );
        if ("swatches" in it)
          return (
            <div
              key={`sw-${i}`}
              className="qzk-ctx-swatches"
              role="group"
              aria-label="Colors"
              onMouseEnter={(e) => hover.enter(null, e)}
            >
              {it.swatches.map((sw) => (
                <button
                  key={sw.key}
                  className={`qzk-ctx-swatch${sw.active ? " active" : ""}`}
                  title={sw.title}
                  aria-pressed={sw.active}
                  style={{ background: sw.css }}
                  onClick={() => {
                    onClose();
                    sw.run();
                  }}
                />
              ))}
            </div>
          );
        const ref = (el: HTMLButtonElement | null) => {
          itemRefs.current[i] = el;
        };
        if ("submenu" in it) {
          const expanded = openSub?.row === it.label;
          return (
            <div key={keyOf(it.label)} className="qzk-ctx-subwrap" onMouseEnter={(e) => hover.enter(it.disabled ? null : it.label, e)}>
              <ContextMenuRow
                item={it}
                gutter={gutter}
                banner={banner}
                buttonRef={ref}
                expanded={expanded}
                // A click OPENS the flyout and never closes it: a mouse has
                // already hover-opened it by the time it clicks, so a toggle
                // here shut the submenu the user was reaching for. Enter/Space
                // on the focused parent arrives here too and opens it with
                // focus on its first item; ArrowLeft collapses it.
                onActivate={() => hover.open(it.label)}
              />
              {expanded && (
                <FlyoutBox boxRef={hover.flyout} onPointerEnter={hover.hold}>
                  <MenuList
                    items={it.submenu}
                    label={it.label}
                    onClose={onClose}
                    onNavigateRoot={onNavigateRoot}
                    returnTo={returnTo}
                    autoFocusFirst={openSub.via === "key"}
                    onCollapse={() => {
                      hover.close();
                      itemRefs.current[i]?.focus();
                    }}
                  />
                </FlyoutBox>
              )}
            </div>
          );
        }
        return (
          <ContextMenuRow
            key={keyOf(it.label)}
            item={it}
            group={group}
            gutter={gutter}
            banner={banner}
            buttonRef={ref}
            onMouseEnter={(e) => hover.enter(null, e)}
            onActivate={(e) => {
              // The item unmounts with the menu; leave a forwarding address for
              // useDialogFocus (see restoreFocusTo). A property, not a shared
              // module: a leaf imported by two lazy chunks is hoisted into the
              // eager entry.
              (e.currentTarget as MenuReturnItem).qzMenuReturn = returnTo ?? undefined;
              onClose();
              it.run();
            }}
          />
        );
      })}
    </div>
  );
}

export default function ContextMenu({ x, y, items, onClose, help, onNavigateRoot, returnFocus, ariaLabel, owner, startAtEnd }: Props) {
  const rootRef = useRef<HTMLDivElement>(null);
  // The window the menu opens in: the one focused when it was asked for (the right-click came from there).
  const [doc] = useState(focusedDoc);
  // Captured once, synchronously, before the menu steals focus — GUI_INTERACTION
  // #8's "Esc returns focus to the invoking element" (a keyboard-opened row,
  // the "⋯" resting-cue button, or nothing for a plain mouse right-click).
  const [prevFocus] = useState<HTMLElement | null>(
    () => returnFocus ?? (doc.activeElement as HTMLElement | null),
  );

  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      // Flyouts are DOM descendants of the root box, so this single guard
      // covers the whole (possibly nested) menu tree.
      const t = e.target as Element;
      // A flyout portaled out of a scrolling root (M7) is not a DOM descendant of the root box.
      if (rootRef.current && !rootRef.current.contains(t) && !owner?.contains(t) && !t.closest?.("[data-qz-flyout]")) onClose();
    };
    const onKey = (e: KeyboardEvent) => {
      // GUI_INTERACTION #9: an open menu OWNS Escape — stop it here so it
      // never also reaches a window-level consumer underneath (e.g. the
      // plot-tool Esc handler reverting the active tool to Pointer as an
      // unrelated side effect of closing this menu).
      if (e.key === "Escape") {
        e.stopPropagation();
        onClose();
        // GUI_INTERACTION #8: return focus to whatever opened the menu.
        prevFocus?.focus?.();
      }
    };
    const win = ownerWin(doc);
    doc.addEventListener("mousedown", onDown);
    doc.addEventListener("keydown", onKey);
    // The menu's own scrolling (M7) and a scroll of a region it was not opened over do not close it (menuScroll.ts).
    const onScroll = (e: Event) => void (scrollClosesMenu(e.target, x, y) && onClose());
    win.addEventListener("scroll", onScroll, true);
    win.addEventListener("resize", onClose);
    return () => {
      doc.removeEventListener("mousedown", onDown);
      doc.removeEventListener("keydown", onKey);
      win.removeEventListener("scroll", onScroll, true);
      win.removeEventListener("resize", onClose);
    };
  }, [onClose, prevFocus, doc, owner, x, y]);

  // The Help footer hands focus back to `prevFocus` before Help opens, so
  // closing Help lands on the object the menu was opened from.
  const visibleItems = appendContextHelp(items, help, prevFocus);
  return createPortal(
    <MenuDoc.Provider value={doc}>
    <PopupBox x={x} y={y} boxRef={rootRef}>
      <MenuList
        items={visibleItems}
        label={ariaLabel ?? "Context menu"}
        onClose={onClose}
        onNavigateRoot={onNavigateRoot}
        returnTo={prevFocus}
        autoFocusFirst
        startAtEnd={startAtEnd}
      />
    </PopupBox>
    </MenuDoc.Provider>,
    doc.body,
  );
}
