// A dropdown whose choices are PICTURES with names (symbol shape, line dash, fill pattern, arrowhead): a button showing the
// current choice, and a list in a portal. One shared component so every picker keys, flips and closes the same way.
// Keys (focus stays on the button; the list is its `aria-activedescendant`): arrows, Home / End, type-ahead, Enter or Space
// to take, Escape to close without taking. The list is bounded by the WINDOW only (never by the dialog it opens from): it
// flips upward when the room below is smaller, and when neither side fits it caps its height at a whole number of rows so no
// row is cut at an end, and scrolls. It belongs to the dialog that opened it
// (`data-modal-layer`, lib/modalInert.ts) and claims Escape like the symbol palette does.

import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import clsx from "clsx";

import { Z } from "../../lib/layers";
import { ownerDoc, ownerWin } from "../../lib/ownDocument";
import Icon from "../../lib/Icon";
import { CHEVRON_DOWN } from "../../lib/glyphPaths";

export interface IconOption {
  value: string;
  label: string;
  icon: ReactNode;
}

interface Props {
  options: readonly IconOption[];
  value: string;
  onChange: (value: string) => void;
  "aria-label": string;
  disabled?: boolean;
  title?: string;
  "aria-describedby"?: string;
  id?: string;
  className?: string;
}

const PAD = 6;

/** Where the list goes: below the button, or above it when that side has more room; clamped to `bounds`. */
export function listPlacement(
  anchor: { left: number; right: number; top: number; bottom: number },
  bounds: { left: number; right: number; top: number; bottom: number },
  natural: { width: number; height: number },
  row = 0,
): { left: number; top: number; maxHeight: number; width: number } {
  const below = bounds.bottom - anchor.bottom - PAD;
  const above = anchor.top - bounds.top - PAD;
  const up = natural.height > below && above > below;
  let room = Math.max(60, up ? above : below);
  // A list that must scroll shows whole rows: its 2 px border plus a whole number of rows (no vertical padding), so at both
  // ends of the scroll no row is cut.
  if (row > 0 && natural.height > room) room = Math.max(row, Math.floor((room - 2) / row) * row) + 2;
  const height = Math.min(natural.height, room);
  const width = Math.min(Math.max(natural.width, anchor.right - anchor.left), bounds.right - bounds.left - 2 * PAD);
  const left = Math.min(Math.max(anchor.left, bounds.left + PAD), Math.max(bounds.left + PAD, bounds.right - PAD - width));
  return { left, top: up ? anchor.top - height - 2 : anchor.bottom + 2, maxHeight: room, width };
}

export default function IconSelect({ options, value, onChange, disabled, title, id, className, ...rest }: Props) {
  const label = rest["aria-label"];
  const uid = useId();
  const btnRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const typed = useRef({ text: "", at: 0 });
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [pos, setPos] = useState<{ left: number; top: number; maxHeight: number; width: number } | null>(null);
  const current = options.find((o) => o.value === value);
  const index = Math.max(0, options.findIndex((o) => o.value === value));

  const openList = () => {
    if (disabled) return;
    setActive(index);
    setOpen(true);
  };
  const close = () => {
    setOpen(false);
    setPos(null);
  };
  const take = (i: number) => {
    const o = options[i];
    close();
    btnRef.current?.focus();
    if (o && o.value !== value) onChange(o.value);
  };

  useLayoutEffect(() => {
    const btn = btnRef.current;
    const list = listRef.current;
    if (!open || !btn || !list) return;
    const a = btn.getBoundingClientRect();
    const bounds = { left: 0, top: 0, right: ownerWin(btn).innerWidth, bottom: ownerWin(btn).innerHeight };
    // The natural size is measured with the list unconstrained (its style has no maxHeight until `pos` is set).
    const rowH = list.querySelector<HTMLElement>('[role="option"]')?.offsetHeight ?? 0;
    setPos(listPlacement(a, bounds, { width: list.scrollWidth + 16, height: list.scrollHeight }, rowH));
  }, [open, options.length]);

  useEffect(() => {
    if (!open) return;
    ownerDoc(btnRef.current).getElementById(`${uid}-o${active}`)?.scrollIntoView?.({ block: "nearest" });
  }, [open, active, uid, pos]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!listRef.current?.contains(t) && !btnRef.current?.contains(t)) close();
    };
    // Escape closes the list and nothing below it: the preventDefault is the claim the shared registry reads.
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || e.defaultPrevented) return;
      e.preventDefault();
      close();
      btnRef.current?.focus();
    };
    const onScroll = (e: Event) => {
      if (!listRef.current?.contains(e.target as Node)) close();
    };
    const doc = ownerDoc(btnRef.current); // the window the select is shown in
    const win = ownerWin(btnRef.current);
    doc.addEventListener("mousedown", onDown);
    doc.addEventListener("keydown", onKey);
    win.addEventListener("scroll", onScroll, true);
    win.addEventListener("resize", close);
    return () => {
      doc.removeEventListener("mousedown", onDown);
      doc.removeEventListener("keydown", onKey);
      win.removeEventListener("scroll", onScroll, true);
      win.removeEventListener("resize", close);
    };
  }, [open]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (disabled || e.ctrlKey || e.metaKey || e.altKey) return;
    const n = options.length;
    const move = (to: number) => {
      e.preventDefault();
      if (!open) setOpen(true);
      setActive(Math.min(n - 1, Math.max(0, to)));
    };
    if (e.key === "ArrowDown") return move(open ? active + 1 : index);
    if (e.key === "ArrowUp") return move(open ? active - 1 : index);
    if (e.key === "Home") return move(0);
    if (e.key === "End") return move(n - 1);
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      return open ? take(active) : openList();
    }
    if (e.key === "Tab" && open) return close();
    if (e.key.length === 1) {
      const now = Date.now();
      const t = typed.current;
      t.text = now - t.at > 700 ? e.key.toLowerCase() : t.text + e.key.toLowerCase();
      t.at = now;
      const from = t.text.length === 1 ? (open ? active : index) + 1 : open ? active : index;
      const order = [...options.keys()].map((k) => (k + from) % n);
      const hit = order.find((k) => options[k]!.label.toLowerCase().startsWith(t.text));
      if (hit !== undefined) move(hit);
    }
  };

  return (
    <>
      <button
        ref={btnRef}
        id={id}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${uid}-list` : undefined}
        aria-activedescendant={open ? `${uid}-o${active}` : undefined}
        aria-label={label}
        aria-describedby={rest["aria-describedby"]}
        data-value={value}
        title={title ?? current?.label}
        disabled={disabled}
        className={clsx("qz-btn qz-iconsel", className)}
        onClick={() => (open ? close() : openList())}
        onKeyDown={onKeyDown}
      >
        <span className="qz-iconsel-pic" aria-hidden="true">{current?.icon}</span>
        <span className="qz-iconsel-name">{current?.label ?? value}</span>
        <span className="qz-iconsel-caret" aria-hidden="true"><Icon d={CHEVRON_DOWN} /></span>
      </button>
      {open &&
        createPortal(
          <div
            ref={listRef}
            id={`${uid}-list`}
            role="listbox"
            aria-label={label}
            data-modal-layer=""
            className="qz-iconsel-list"
            style={{ position: "fixed", zIndex: Z.modalPopover, visibility: pos ? "visible" : "hidden", left: pos?.left ?? 0, top: pos?.top ?? 0, width: pos?.width, maxHeight: pos?.maxHeight }}
          >
            {options.map((o, i) => (
              <div
                key={o.value}
                id={`${uid}-o${i}`}
                role="option"
                aria-selected={o.value === value}
                data-value={o.value}
                className={clsx("qz-iconsel-opt", i === active && "active", o.value === value && "chosen")}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => take(i)}
              >
                <span className="qz-iconsel-pic" aria-hidden="true">{o.icon}</span>
                <span className="qz-iconsel-name">{o.label}</span>
              </div>
            ))}
          </div>,
          ownerDoc(btnRef.current).body,
        )}
    </>
  );
}
