// The Action bar's buttons, menu buttons and split buttons. A control that does not apply stays in place and stays
// focusable (`aria-disabled`): its reason is its tooltip and description, and pressing it says the reason in the
// status line instead of doing nothing, with a link where one step fixes it (store/disabledFix).

import { useId, useRef, useState, type KeyboardEvent } from "react";

import { offerFix } from "../../store/disabledFix";
import { useApp } from "../../store/useApp";
import ContextMenu from "../overlays/ContextMenu";
import type { ContextMenuItem } from "../overlays/contextMenuTypes";
import BarIcon from "./BarIcon";
import type { BarButtonSpec, BarControl, BarMenuSpec } from "./barTypes";
import { Button } from "../primitives/ButtonSelect";
import Icon from "../../lib/Icon";
import { CHEVRON_DOWN } from "../../lib/glyphPaths";

/** Marks a control the toolbar's arrow keys visit (./useBarRoving). */
export const BAR_STOP = { "data-bar-stop": "" };

function Face({ glyph, text }: { glyph?: string; text?: string }) {
  return (
    <>
      {glyph && <BarIcon glyph={glyph} />}
      {text && <span className="qzk-bar-text">{text}</span>}
    </>
  );
}

function Reason({ id, off }: { id: string; off?: string | null }) {
  return off ? <span id={id} hidden>{off}</span> : null;
}

/** Pressing a control that does not apply says why in the status line (a live region), and offers the fix. */
function useSayWhy() {
  const setStatus = useApp((s) => s.setStatus);
  return (name: string, off: string) => {
    setStatus(`${name.replace(/…$/, "")}: ${off}`, "warn");
    offerFix(off);
  };
}

export function BarButton({ spec }: { spec: BarButtonSpec }) {
  const { name, desc, shortcut, glyph, text, pressed, off, run } = spec;
  const sayWhy = useSayWhy();
  const reasonId = useId();
  return (
    <>
      <Button variant="bare"
        type="button"
        className={`qzk-bar-btn${text ? " labelled" : ""}`}
        {...BAR_STOP}
        aria-label={name}
        aria-pressed={pressed}
        aria-disabled={off ? true : undefined}
        aria-describedby={off ? reasonId : undefined}
        data-tip={name}
        data-tip-desc={off ?? desc}
        data-tip-key={shortcut}
        onClick={() => (off ? sayWhy(name, off) : run())}
      >
        <Face glyph={glyph} text={text} />
      </Button>
      <Reason id={reasonId} off={off} />
    </>
  );
}

export function BarMenu({ spec, caretOnly = false }: { spec: BarMenuSpec; caretOnly?: boolean }) {
  const { id, name, desc, glyph, text, pressed, off, items } = spec;
  const sayWhy = useSayWhy();
  const reasonId = useId();
  const ref = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState<{ x: number; y: number; items: ContextMenuItem[] } | null>(null);
  // The menu closes itself on the press that lands on its own button; without this the click would open it again.
  const wasOpen = useRef(false);
  const show = () => {
    if (off) return sayWhy(name, off);
    const r = ref.current?.getBoundingClientRect();
    setOpen({ x: r?.left ?? 0, y: (r?.bottom ?? 0) + 4, items: items() });
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "ArrowDown" || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    e.stopPropagation(); // the toolbar's own arrows are Left and Right
    show();
  };
  return (
    <>
      <Button variant="bare"
        ref={ref}
        type="button"
        className={`qzk-bar-btn${caretOnly ? " caret" : ""}${text ? " labelled" : ""}${pressed ? " on" : ""}`}
        {...BAR_STOP}
        data-bar-menu={id}
        aria-label={name}
        aria-haspopup="menu"
        aria-expanded={open !== null}
        aria-disabled={off ? true : undefined}
        aria-describedby={off ? reasonId : undefined}
        data-tip={open ? undefined : name}
        data-tip-desc={off ?? desc}
        onPointerDown={() => { wasOpen.current = open !== null; }}
        onKeyDown={onKeyDown}
        onClick={() => {
          const toggleShut = wasOpen.current;
          wasOpen.current = false;
          if (toggleShut) setOpen(null);
          else show();
        }}
      >
        {!caretOnly && <Face glyph={glyph} text={text} />}
        <span className="qzk-bar-caret qzk-caret" aria-hidden="true"><Icon d={CHEVRON_DOWN} /></span>
      </Button>
      <Reason id={reasonId} off={off} />
      {open && <ContextMenu x={open.x} y={open.y} items={open.items} ariaLabel={name} onClose={() => setOpen(null)} />}
    </>
  );
}

export function BarControlView({ control }: { control: BarControl }) {
  if (control.type === "button") return <BarButton spec={control} />;
  if (control.type === "menu") return <BarMenu spec={control} />;
  if (control.type === "node") return <>{control.node}</>;
  return (
    <span className="qzk-bar-split">
      <BarButton spec={control.main} />
      <BarMenu spec={control.menu} caretOnly />
    </span>
  );
}

const buttonItem = (b: BarButtonSpec): ContextMenuItem => ({
  label: b.name, run: b.run, checked: b.pressed, disabled: Boolean(b.off), title: b.off ?? undefined, shortcutLabel: b.shortcut,
});

/** A control's rows in the More menu: the same names, states and reasons as on the bar. */
export function controlItems(c: BarControl): ContextMenuItem[] {
  if (c.type === "button") return [buttonItem(c)];
  if (c.type === "node") return c.items();
  if (c.type === "menu") return [{ label: c.name, submenu: c.off ? [] : c.items(), disabled: Boolean(c.off), title: c.off ?? undefined }];
  return [buttonItem(c.main), { label: c.menu.name, submenu: c.menu.off ? [] : c.menu.items(), disabled: Boolean(c.menu.off), title: c.menu.off ?? undefined }];
}
