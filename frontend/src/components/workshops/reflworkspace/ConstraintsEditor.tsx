// Model pane: the constraints editor. One row per constraint, "target = expression",
// shown with layer names ("Film.thickness") and stored with the positional wire
// names the fit reads. An edit that the validator refuses stays in the box with
// its reason under the row and is not stored.

import { useState } from "react";

import { Button, Select } from "../../primitives";
import { IconButton } from "../../primitives/IconButton";
import HelpButton from "../../primitives/HelpButton";
import { targetOptions, toFriendly, toWire, type TargetOption } from "./modelPaneView";
import { isDomainTie } from "../../../lib/reflWsDomain";
import { isGroupTie } from "./reflWsSharing";
import type { WsConstraint, WsModel } from "./reflWsTypes";
import Icon from "../../primitives/Icon";
import { MINUS } from "../../../lib/glyphPaths";

/** `null` = fine; otherwise the reason, in one short sentence. */
export type ValidateExpr = (expr: string, target: string) => string | null;

function check(validate: ValidateExpr | undefined, expr: string, target: string): string | null {
  if (expr.trim() === "") return "Enter an expression.";
  return validate ? validate(expr, target) : null;
}

function ConstraintRow({
  model,
  options,
  target,
  expr,
  stored,
  onTarget,
  onCommit,
  onRemove,
  validate,
  name,
}: {
  model: WsModel;
  options: TargetOption[];
  target: string;
  expr: string;
  stored: boolean;
  onTarget: (target: string) => void;
  onCommit: (wireExpr: string) => void;
  onRemove: () => void;
  validate: ValidateExpr | undefined;
  name: string;
}) {
  const shown = toFriendly(expr, model);
  const [draft, setDraft] = useState<string | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const text = draft ?? shown;
  const commit = () => {
    if (draft === null || draft === shown) return setDraft(null);
    const wire = toWire(draft, model);
    const why = check(validate, wire, target);
    setRefused(why);
    if (why === null) {
      setDraft(null);
      onCommit(wire);
    }
  };
  // A stored constraint is re-checked as the model changes (a layer was removed).
  const message = refused ?? (stored && draft === null ? check(validate, expr, target) : null);
  const known = options.some((o) => o.value === target);
  return (
    <li className="qzk-ws-constraint">
      <div className="qzk-ws-constraint-row">
        <Select
          aria-label={`Target of ${name}`}
          options={known ? options : [{ value: target, label: toFriendly(target, model) }, ...options]}
          value={target}
          onChange={(e) => onTarget(e.target.value)}
        />
        <span aria-hidden="true">=</span>
        <input
          className="qz-input qzk-ws-expr"
          aria-label={`Expression of ${name}`}
          aria-invalid={message !== null}
          value={text}
          placeholder="e.g. Film.thickness * 2"
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === "Enter") commit();
            if (e.key === "Escape" && draft !== null) {
              e.stopPropagation();
              setDraft(null);
              setRefused(null);
            }
          }}
        />
        <IconButton label={`Delete ${name}`} description="Delete constraint" onClick={onRemove}>
          <Icon d={MINUS} />
        </IconButton>
      </div>
      {message && (
        <div className="qzk-ds-meta qzk-ws-msg" role="alert">
          {message}
        </div>
      )}
    </li>
  );
}

export default function ConstraintsEditor({
  model,
  polarized,
  validate,
  onSet,
  onRemove,
}: {
  model: WsModel;
  polarized: boolean;
  validate?: ValidateExpr;
  onSet: (c: WsConstraint) => void;
  onRemove: (id: string) => void;
}) {
  const options = targetOptions(model, polarized);
  const [adding, setAdding] = useState<string | null>(null); // the new row's target
  const nextId = () => {
    let n = model.constraints.length + 1;
    while (model.constraints.some((c) => c.id === `constraint-${n}`)) n++;
    return `constraint-${n}`;
  };

  // The ties that make the second stack a magnetic domain of the first are the domain's, not the user's: they are not listed.
  // The ties of the value menu's groups are the menu's: they are not listed either.
  const own = model.constraints.filter((c) => !isDomainTie(c) && !isGroupTie(c));
  return (
    <details className="qzk-ws-section qzk-ws-fold" aria-label="Constraints">
      <summary>Constraints{own.length > 0 ? ` (${own.length})` : ""}</summary>
      <header className="qzk-ws-head">
        <h3 className="qz-sr-only">Constraints</h3>
        <HelpButton topic="refl-constraints" label="constraints" />
        <Button size="sm" onClick={() => setAdding(options[0]?.value ?? "scale")} disabled={adding !== null}>
          Add constraint
        </Button>
      </header>
      <ul className="qzk-ws-constraints">
        {own.map((c, i) => (
          <ConstraintRow
            key={c.id}
            model={model}
            options={options}
            target={c.target}
            expr={c.expr}
            stored
            name={`constraint ${i + 1}`}
            validate={validate}
            onTarget={(target) => onSet({ ...c, target })}
            onCommit={(expr) => onSet({ ...c, expr })}
            onRemove={() => onRemove(c.id)}
          />
        ))}
        {adding !== null && (
          <ConstraintRow
            key="new"
            model={model}
            options={options}
            target={adding}
            expr=""
            stored={false}
            name="new constraint"
            validate={validate}
            onTarget={setAdding}
            onCommit={(expr) => {
              onSet({ id: nextId(), target: adding, expr });
              setAdding(null);
            }}
            onRemove={() => setAdding(null)}
          />
        )}
      </ul>
      {own.length === 0 && adding === null && (
        <p className="qzk-ds-meta qzk-ws-empty">No constraints.</p>
      )}
    </details>
  );
}
