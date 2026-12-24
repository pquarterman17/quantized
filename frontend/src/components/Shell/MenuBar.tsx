import { useEffect, useMemo, useRef, useState } from "react";

import ContextMenu, { preloadContextMenu, type ContextMenuItem } from "../overlays/ContextMenuLazy";
import { formatShortcut, isMacPlatform } from "../../lib/shortcutFormat";
import {
  mergeCommands,
  PALETTE_LABEL,
  PALETTE_SHORTCUT,
  useCommands,
  type Action,
} from "../../store/commands";
import { useApp } from "../../store/useApp";
import { MENUBAR_ACCESS_EVENT } from "../../lib/menubarAccess";

const IS_MAC = isMacPlatform();
const MENUS = [
  "File",
  "Edit",
  "Data",
  "Plot",
  "Insert",
  "Analyze",
  "Tools",
  "View",
  "Window",
  "Help",
] as const;
type MenuBuilder = typeof import("./appMenuModel").buildAppMenuItems;
let menuModelPromise: Promise<MenuBuilder> | null = null;

function loadMenuModel(): Promise<MenuBuilder> {
  menuModelPromise ??= import("./appMenuModel").then(
    (module) => module.buildAppMenuItems,
  );
  return menuModelPromise;
}

interface OpenMenu {
  label: string;
  x: number;
  y: number;
}

interface MenuBarProps {
  actions: Action[];
  onOpenPalette: () => void;
}

export default function MenuBar({ actions, onOpenPalette }: MenuBarProps) {
  const [open, setOpen] = useState<OpenMenu | null>(null);
  const [focusedMenu, setFocusedMenu] = useState<string>(MENUS[0]);
  const [buildMenuItems, setBuildMenuItems] = useState<MenuBuilder | null>(null);
  const buttonRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  // Subscribed so an open File menu re-renders when Recent changes; the
  // menu model reads the list itself (appMenuModel.recentMenuItems).
  useApp((s) => s.recent);
  const menuCmds = useCommands((s) => s.menuCommands);
  const allActions = useMemo(
    () => mergeCommands(actions, menuCmds),
    [actions, menuCmds],
  );
  const format = (shortcut: string) => formatShortcut(shortcut, IS_MAC);
  const warmMenuModel = () => {
    if (!buildMenuItems)
      void loadMenuModel().then((builder) => setBuildMenuItems(() => builder));
  };

  // Start the small menu-model chunk as soon as the persistent shell mounts.
  // Pointer/focus warming remains as a fallback, but cannot be the only path:
  // a fast click (or an automated click that does not dwell on the trigger)
  // can otherwise set aria-expanded while there are still no items to render.
  // The menu body itself is on demand too (bundle diet slice 26, see
  // ../overlays/ContextMenuLazy.tsx): warm it in the same effect, so the
  // first menu, here or anywhere else in the app, opens on its click's frame.
  useEffect(() => {
    void loadMenuModel().then((builder) => setBuildMenuItems(() => builder));
    void preloadContextMenu();
  }, []);

  const positionFor = (label: string): OpenMenu | null => {
    const trigger = buttonRefs.current[label];
    if (!trigger) return null;
    const rect = trigger.getBoundingClientRect();
    return { label, x: rect.left, y: rect.bottom + 2 };
  };

  const openMenu = (label: string) => {
    warmMenuModel();
    if (label === "Help")
      void import("../../store/diagnostics").catch(() => {});
    const next = positionFor(label);
    if (next) setOpen(next);
  };

  const moveTopLevel = (from: string, direction: -1 | 1, keepOpen: boolean) => {
    const current = MENUS.indexOf(from as (typeof MENUS)[number]);
    const index = (current + direction + MENUS.length) % MENUS.length;
    const label = MENUS[index];
    setFocusedMenu(label);
    buttonRefs.current[label]?.focus();
    if (keepOpen) openMenu(label);
  };

  const itemsFor = (label: string): ContextMenuItem[] => {
    if (!buildMenuItems) return [];
    if (label === "Help") {
      // About is the last row, under the palette, so it is kept out of the model's list.
      const about = allActions.find((action) => action.id === "about");
      const help = buildMenuItems(
        "Help",
        allActions.filter((action) => action.group === "Help" && action !== about),
        format,
      );
      return [
        ...help,
        { separator: true },
        {
          label: PALETTE_LABEL,
          shortcutLabel: format(PALETTE_SHORTCUT),
          run: onOpenPalette,
        },
        ...(about ? [{ label: about.label, run: about.run }] : []),
      ];
    }
    // Every command: the model keeps `label`'s own plus its cross-listed
    // ones (File > Export also offers figure export — figures audit #18),
    // and File's Recent / Manage recent flyouts (built in the same lazy model).
    return buildMenuItems(label, allActions, format);
  };

  // Alt+letter / F10 menu-bar access (UX menus N13; provisional, owner to confirm). useGlobalShortcuts dispatches
  // this event: a label opens that menu, none (F10) just moves focus onto the bar.
  useEffect(() => {
    const onAccess = (e: Event) => {
      const label = (e as CustomEvent<{ label?: string }>).detail?.label;
      if (label) {
        setFocusedMenu(label);
        buttonRefs.current[label]?.focus();
        openMenu(label);
      } else {
        buttonRefs.current[focusedMenu]?.focus();
      }
    };
    window.addEventListener(MENUBAR_ACCESS_EVENT, onAccess);
    return () => window.removeEventListener(MENUBAR_ACCESS_EVENT, onAccess);
  });

  const openItems = open ? itemsFor(open.label) : [];

  return (
    <nav
      className="qzk-menubar"
      onPointerEnter={warmMenuModel}
      onFocus={warmMenuModel}
    >
      <div role="menubar" aria-label="Application menu">
      {MENUS.map((label) => {
        const expanded = open?.label === label;
        return (
          <button
            key={label}
            ref={(node) => {
              buttonRefs.current[label] = node;
            }}
            type="button"
            role="menuitem"
            aria-haspopup="menu"
            aria-keyshortcuts={`Alt+${label[0]}`}
            aria-expanded={expanded}
            className={`qzk-menu${expanded ? " open" : ""}`}
            tabIndex={focusedMenu === label ? 0 : -1}
            onFocus={() => setFocusedMenu(label)}
            onClick={() => (expanded ? setOpen(null) : openMenu(label))}
            onMouseEnter={() => open && openMenu(label)}
            onKeyDown={(event) => {
              if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
                event.preventDefault();
                moveTopLevel(
                  label,
                  event.key === "ArrowRight" ? 1 : -1,
                  open !== null,
                );
              } else if (
                event.key === "ArrowDown" ||
                event.key === "Enter" ||
                event.key === " "
              ) {
                event.preventDefault();
                openMenu(label);
              } else if (event.key === "Home" || event.key === "End") {
                event.preventDefault();
                const target =
                  event.key === "Home" ? MENUS[0] : MENUS[MENUS.length - 1];
                setFocusedMenu(target);
                buttonRefs.current[target]?.focus();
                if (open) openMenu(target);
              }
            }}
          >
            {label}
          </button>
        );
      })}
      </div>

      {open && openItems.length > 0 && (
        <ContextMenu
          key={open.label}
          x={open.x}
          y={open.y}
          items={openItems}
          ariaLabel={open.label}
          onClose={() => setOpen(null)}
          onNavigateRoot={(direction) =>
            moveTopLevel(open.label, direction, true)
          }
          returnFocus={buttonRefs.current[open.label]}
        />
      )}

      <span className="qzk-spacer" />
      <button
        type="button"
        className="qzk-search"
        onClick={onOpenPalette}
        data-tip={PALETTE_LABEL}
        data-tip-key={format(PALETTE_SHORTCUT)}
      >
        <span aria-hidden="true">⌕</span>
        <span>Search…</span>
        <span className="qz-shortcut">{format(PALETTE_SHORTCUT)}</span>
      </button>
    </nav>
  );
}
