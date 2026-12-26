// A type-or-pick box for a size or width: the number box the field already is (typing keeps its own validation: range,
// decimals, "auto" when blank), plus a button that lists the common values. The box itself is the combobox (focus never
// leaves it; the list is its `aria-activedescendant`): ArrowDown / ArrowUp open and move, Home / End jump while open, Enter
// takes the highlighted value (with no list open Enter is the field's own commit), Escape closes the list and nothing below
// it, any other key closes it and goes to the box. The list is bounded by the WINDOW only (never by the dialog), shares its
// placement with `IconSelect` and its look with the other dropdown lists, and belongs to the dialog that opened it
// (`data-modal-layer`, lib/modalInert.ts).

import { cloneElement, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactElement } from "react";
import { createPortal } from "react-dom";
import clsx from "clsx";

import { Z } from "../../lib/layers";
import { SIZE_PRESETS, type SizePresetKind } from "../../lib/sizePresets";
import { listPlacement } from "./IconSelect";
import { ownerDoc, ownerWin } from "../../lib/ownDocument";
import Icon from "../../lib/Icon";
import { CHEVRON_DOWN } from "../../lib/glyphPaths";

interface ChildProps {
  value?: string | number;
  placeholder?: string;
  disabled?: boolean;
  onKeyDown?: (e: KeyboardEvent<HTMLInputElement>) => void;
}

interface Props {
  /** A kind of quantity (`lib/sizePresets.ts`) or a list; absent = a plain box (a caller whose fields only some take a list). */
  presets?: SizePresetKind | readonly number[];
  /** Takes the picked value as the text the box would hold: the field's own way of writing a typed value. */
  onPick: (text: string) => void;
  /** The field's name; the button is "<label>, common values". */
  label?: string;
  /** The box: an `<input>`, a `NumberField` or anything that spreads `role`, `aria-*` and `onKeyDown` onto one. */
  children: ReactElement<ChildProps>;
}

export default function SizeCombo({ presets, onPick, label, children }: Props) {
  const values: readonly number[] = presets === undefined ? [] : typeof presets === "string" ? SIZE_PRESETS[presets] : presets;
  const uid = useId();
  const wrapRef = useRef<HTMLSpanElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [pos, setPos] = useState<{ left: number; top: number; maxHeight: number; width: number } | null>(null);
  const disabled = !!children.props.disabled;
  const numberOf = (v: unknown): number => (v === undefined || v === null || String(v).trim() === "" ? NaN : Number(v));
  const current = numberOf(children.props.value);
  const at = values.indexOf(current);
  // The row the list opens on: the box's value when it is in the list; else the nearest list value to what the box shows (its
  // value, or the default it holds as a placeholder), highlighted but not selected.
  const shown = Number.isFinite(current) ? current : numberOf(children.props.placeholder);
  const nearest = Number.isFinite(shown) ? values.reduce((best, v, i) => (Math.abs(v - shown) < Math.abs(values[best]! - shown) ? i : best), 0) : -1;
  const start = at >= 0 ? at : nearest;
  const input = () => wrapRef.current?.querySelector("input") ?? null;

  const close = () => {
    setOpen(false);
    setPos(null);
  };
  const openList = () => {
    if (disabled) return;
    setActive(start);
    setOpen(true);
  };
  const take = (i: number) => {
    const v = values[i];
    close();
    input()?.focus();
    if (v !== undefined) onPick(String(v));
  };

  useLayoutEffect(() => {
    const wrap = wrapRef.current;
    const list = listRef.current;
    if (!open || !wrap || !list) return;
    const rowH = list.querySelector<HTMLElement>('[role="option"]')?.offsetHeight ?? 0;
    const r = wrap.getBoundingClientRect();
    // a short list of numbers: as wide as it needs, not as the (possibly stretched) box
    setPos(listPlacement({ left: r.left, right: Math.min(r.right, r.left + 96), top: r.top, bottom: r.bottom }, { left: 0, top: 0, right: ownerWin(wrap).innerWidth, bottom: ownerWin(wrap).innerHeight }, { width: list.scrollWidth + 16, height: list.scrollHeight }, rowH));
  }, [open, values.length]);

  useEffect(() => {
    if (open) ownerDoc(wrapRef.current).getElementById(`${uid}-o${active}`)?.scrollIntoView?.({ block: "nearest" });
  }, [open, active, uid, pos]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (!listRef.current?.contains(t) && !wrapRef.current?.contains(t)) close();
    };
    const onScroll = (e: Event) => {
      if (!listRef.current?.contains(e.target as Node)) close();
    };
    const doc = ownerDoc(wrapRef.current); // the window the box is shown in
    const win = ownerWin(wrapRef.current);
    doc.addEventListener("mousedown", onDown);
    win.addEventListener("scroll", onScroll, true);
    win.addEventListener("resize", close);
    return () => {
      doc.removeEventListener("mousedown", onDown);
      win.removeEventListener("scroll", onScroll, true);
      win.removeEventListener("resize", close);
    };
  }, [open]);

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const n = values.length;
    const claim = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    if (!e.ctrlKey && !e.metaKey && !e.altKey && !disabled) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        claim();
        if (!open) {
          setActive(start >= 0 ? start : e.key === "ArrowDown" ? 0 : n - 1);
          setOpen(true);
        } else setActive(Math.min(n - 1, Math.max(0, active + (e.key === "ArrowDown" ? 1 : -1))));
        return;
      }
      if (open && (e.key === "Home" || e.key === "End")) {
        claim();
        setActive(e.key === "Home" ? 0 : n - 1);
        return;
      }
      if (open && e.key === "Enter" && active >= 0) {
        claim();
        take(active);
        return;
      }
    }
    if (open && e.key === "Escape") {
      claim();
      close();
      return;
    }
    if (open && (e.key === "Enter" || e.key === "Tab" || e.key.length === 1 || e.key === "Backspace" || e.key === "Delete")) close();
    children.props.onKeyDown?.(e);
  };

  if (presets === undefined) return children;
  const box = cloneElement(children, {
    role: "combobox",
    "aria-haspopup": "listbox",
    "aria-expanded": open,
    "aria-controls": open ? `${uid}-list` : undefined,
    "aria-activedescendant": open && active >= 0 ? `${uid}-o${active}` : undefined,
    "aria-autocomplete": "none",
    onKeyDown,
  } as Partial<ChildProps>);

  return (
    <span ref={wrapRef} className="qz-sizecombo">
      {box}
      <button
        type="button"
        tabIndex={-1}
        disabled={disabled}
        className="qz-btn qz-sizecombo-btn"
        aria-label={`${label ?? "Value"}, common values`}
        title="Common values"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          if (open) close();
          else {
            input()?.focus();
            openList();
          }
        }}
      >
        <span aria-hidden="true"><Icon d={CHEVRON_DOWN} /></span>
      </button>
      {open &&
        createPortal(
          <div
            ref={listRef}
            id={`${uid}-list`}
            role="listbox"
            aria-label={label ? `${label}, common values` : "Common values"}
            data-modal-layer=""
            className="qz-iconsel-list qz-sizecombo-list"
            style={{ position: "fixed", zIndex: Z.modalPopover, visibility: pos ? "visible" : "hidden", left: pos?.left ?? 0, top: pos?.top ?? 0, width: pos?.width, maxHeight: pos?.maxHeight }}
          >
            {values.map((v, i) => (
              <div
                key={v}
                id={`${uid}-o${i}`}
                role="option"
                aria-selected={i === at}
                data-value={v}
                className={clsx("qz-iconsel-opt", i === active && "active", i === at && "chosen")}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => take(i)}
              >
                <span className="qz-iconsel-name">{v}</span>
              </div>
            ))}
          </div>,
          ownerDoc(wrapRef.current).body,
        )}
    </span>
  );
}
