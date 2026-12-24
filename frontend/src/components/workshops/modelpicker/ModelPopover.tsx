// The model picker's popover: search box and grouped listbox, fixed beside its
// button in the button's own document (a tool window may be popped out).

import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";

import { RichText } from "../../primitives";
import type { ModelGroup, ModelOption } from "../../../lib/fitModelCatalog";
import { formulaMarkup } from "../../../lib/formulaMarkup";
import { listen, ownerDoc, ownerWin } from "../../../lib/ownDocument";

interface Props {
  id: string;
  anchor: RefObject<HTMLButtonElement | null>;
  groups: readonly ModelGroup[];
  value: string;
  /** Index of the highlighted row, counted across the groups. */
  active: number;
  query: string;
  onQuery: (q: string) => void;
  onKeyDown: (e: React.KeyboardEvent) => void;
  onHover: (i: number) => void;
  onPick: (value: string) => void;
  onDismiss: () => void;
}

const WIDTH = 420;
const HEIGHT = 460;
const GAP = 8;

/** Under the button, or above it when there is more room there; kept on screen. */
function place(el: HTMLElement | null): React.CSSProperties {
  if (!el) return {};
  const r = el.getBoundingClientRect();
  const win = ownerWin(el);
  const width = Math.min(WIDTH, win.innerWidth - 2 * GAP);
  const left = Math.max(GAP, Math.min(r.left, win.innerWidth - width - GAP));
  const below = win.innerHeight - r.bottom - GAP;
  const above = r.top - GAP;
  return below >= Math.min(HEIGHT, above)
    ? { left, width, top: r.bottom + 2, maxHeight: Math.min(HEIGHT, below) }
    : { left, width, bottom: win.innerHeight - r.top + 2, maxHeight: Math.min(HEIGHT, above) };
}

function Formula({ text }: { text: string }) {
  const markup = formulaMarkup(text);
  return <span className="qz-model-formula">{markup ? <RichText text={markup} /> : text}</span>;
}

const count = (o: ModelOption) => (o.nParams === undefined ? null : `${o.nParams} par.`);

export default function ModelPopover({ id, anchor, groups, value, active, query, onQuery, onKeyDown, onHover, onPick, onDismiss }: Props) {
  const boxRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [style, setStyle] = useState(() => place(anchor.current));
  const doc = ownerDoc(anchor.current);

  useLayoutEffect(() => {
    inputRef.current?.focus();
  }, []);
  useLayoutEffect(() => {
    ownerDoc(boxRef.current).getElementById(`${id}-${active}`)?.scrollIntoView?.({ block: "nearest" });
  }, [active, id, groups]);
  // A window (or a dock in it) that changes size moves the button.
  useEffect(() => listen(ownerWin(anchor.current), "resize", () => setStyle(place(anchor.current))), [anchor]);
  // A press anywhere else closes it (the button toggles by its own click).
  useEffect(
    () =>
      listen(ownerDoc(anchor.current), "pointerdown", (e) => {
        const t = e.target as Node;
        if (!boxRef.current?.contains(t) && !anchor.current?.contains(t)) onDismiss();
      }),
    [anchor, onDismiss],
  );

  let i = 0;
  return createPortal(
    <div ref={boxRef} className="qzk-glass qz-model-pop" style={style} data-modal-layer="">
      <input
        ref={inputRef}
        className="qz-input"
        role="combobox"
        aria-label="Search models"
        aria-expanded="true"
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={groups.length ? `${id}-${active}` : undefined}
        placeholder="Search name, category or formula…"
        value={query}
        onChange={(e) => onQuery(e.target.value)}
        onKeyDown={onKeyDown}
      />
      <div className="qz-model-list" id={`${id}-list`} role="listbox" aria-label="Models">
        {groups.map((g, gi) => (
          // Ids by index: a heading has spaces, and aria-labelledby splits on them.
          <div key={g.group} role="group" aria-labelledby={`${id}-g${gi}`}>
            <div id={`${id}-g${gi}`} className="qz-model-group" role="presentation">{g.group}</div>
            {g.options.map((o) => {
              const n = i++;
              return (
                <div
                  key={o.value}
                  id={`${id}-${n}`}
                  role="option"
                  aria-label={o.label}
                  aria-describedby={`${id}-${n}-d`}
                  aria-selected={n === active}
                  data-value={o.value}
                  className={`qz-model-option${n === active ? " active" : ""}${o.value === value ? " chosen" : ""}`}
                  onMouseMove={() => onHover(n)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => onPick(o.value)}
                >
                  <span className="qz-model-name">
                    <span>{o.label}</span>
                    <span className="qz-model-count">{count(o)}</span>
                  </span>
                  <span id={`${id}-${n}-d`}>{o.formula ? <Formula text={o.formula} /> : null}</span>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      {groups.length === 0 && (
        <div className="qzk-ds-meta qz-model-none" role="status">No model matches "{query.trim()}".</div>
      )}
    </div>,
    doc.body,
  );
}
