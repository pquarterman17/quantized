// The one fit-model picker: a button showing the chosen model, opening a
// searchable popover (recents first, then the categories; each row with its
// formula and parameter count). Used wherever a fit model is chosen or added.
//
// Keys: Enter, Space, the arrows or just typing open it; in the search box the
// arrows, Home/End and PageUp/Down move, Enter selects, Escape closes and gives
// focus back. The popover is portalled so a tool window cannot clip it.

import { useId, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";

import ModelPopover from "./ModelPopover";
import { RECENT_GROUP, readRecents, subscribeRecents } from "../../../lib/fitModelPicker";
import type { ModelGroup, ModelOption } from "../../../lib/fitModelCatalog";
import { searchModels } from "../../../lib/fitModelSearch";
import Icon from "../../primitives/Icon";
import { CHEVRON_DOWN } from "../../../lib/glyphPaths";

const PAGE = 8;
const recentsKey = () => readRecents().join("\n"); // a primitive: a stable snapshot

export interface ModelComboboxProps {
  /** Accessible name of the control. */
  label: string;
  groups: readonly ModelGroup[];
  value: string;
  onChange: (value: string) => void;
  /** Shown when `value` names no option (an "Add a model…" control). */
  placeholder?: string;
  disabled?: boolean;
}

/** Recently fitted models first, MOVED from their categories, so no model is
 *  listed twice. A search runs over the categories as they are. */
function withRecentGroup(groups: readonly ModelGroup[], recents: string): ModelGroup[] {
  const all = new Map(groups.flatMap((g) => g.options).map((o) => [o.value, o] as const));
  // No recents is "", not one recent named "" (a picker may offer an empty value).
  const options = (recents === "" ? [] : recents.split("\n")).flatMap((v): ModelOption[] => (all.has(v) ? [all.get(v)!] : []));
  if (options.length === 0) return [...groups];
  const moved = new Set(options.map((o) => o.value));
  const rest = groups.map((g) => ({ group: g.group, options: g.options.filter((o) => !moved.has(o.value)) })).filter((g) => g.options.length > 0);
  return [{ group: RECENT_GROUP, options }, ...rest];
}

export default function ModelCombobox({ label, groups, value, onChange, placeholder = "Choose a model…", disabled = false }: ModelComboboxProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [cursor, setCursor] = useState(0);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const recents = useSyncExternalStore(subscribeRecents, recentsKey);
  const id = useId();

  const current = groups.flatMap((g) => g.options).find((o) => o.value === value);
  const shown = !open ? [] : query.trim() ? searchModels(groups, query) : withRecentGroup(groups, recents);
  const flat = shown.flatMap((g) => g.options);
  const at = Math.min(cursor, Math.max(0, flat.length - 1));

  const show = (typed = "") => {
    setQuery(typed);
    // Open on the chosen model (its first listing), or the top match of what was typed.
    const list = typed ? [] : withRecentGroup(groups, recents).flatMap((g) => g.options);
    setCursor(Math.max(0, list.findIndex((o) => o.value === value)));
    setOpen(true);
  };
  const close = (refocus = true) => {
    setOpen(false);
    if (refocus) triggerRef.current?.focus();
  };
  const pick = (v: string) => {
    close();
    onChange(v);
  };

  // A disabled or emptied control must not keep a popover up.
  useLayoutEffect(() => {
    if (disabled) setOpen(false);
  }, [disabled]);

  const onSearchKey = (e: React.KeyboardEvent) => {
    const steps: Record<string, number> = { ArrowDown: at + 1, ArrowUp: at - 1, PageDown: at + PAGE, PageUp: at - PAGE, Home: 0, End: flat.length - 1 };
    if (e.key in steps) {
      e.preventDefault();
      setCursor(Math.max(0, Math.min(flat.length - 1, steps[e.key])));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (flat[at]) pick(flat[at].value);
    } else if (e.key === "Escape") {
      e.preventDefault();
      close();
    } else if (e.key === "Tab") {
      close(); // focus goes to the button, so Tab moves on from there
    }
    // Nothing typed here may act on the window or app behind.
    e.stopPropagation();
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        role="combobox"
        aria-label={label}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${id}-list` : undefined}
        data-value={value}
        className="qz-model-trigger"
        disabled={disabled}
        onClick={() => (open ? close() : show())}
        onKeyDown={(e) => {
          if (e.ctrlKey || e.metaKey || e.altKey) return;
          if (e.key === "ArrowDown" || e.key === "ArrowUp") {
            e.preventDefault();
            show();
          } else if (e.key.length === 1 && e.key !== " ") {
            e.preventDefault();
            e.stopPropagation(); // a letter is a search here, not an app shortcut
            show(e.key);
          }
        }}
      >
        <span className="qz-model-trigger-name">{current?.label ?? placeholder}</span>
        <span aria-hidden="true"><Icon d={CHEVRON_DOWN} /></span>
      </button>
      {open && (
        <ModelPopover
          id={id}
          anchor={triggerRef}
          groups={shown}
          value={value}
          active={at}
          query={query}
          onQuery={(q) => {
            setQuery(q);
            setCursor(0);
          }}
          onKeyDown={onSearchKey}
          onHover={setCursor}
          onPick={pick}
          onDismiss={() => close(false)}
        />
      )}
    </>
  );
}
