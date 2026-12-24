// Split out of primitives/index.tsx (R8 bundle-diet pass, 2026-08-23) — see
// that file's header comment for why: every consumer is a lazy workshop or
// Inspector panel (including BufferedNumberField.tsx, which wraps this),
// so this must not live in the eager barrel.
import { useState } from "react";
import type { InputHTMLAttributes, ReactNode } from "react";
import clsx from "clsx";

import type { SizePresetKind } from "../../lib/sizePresets";
import SizeCombo from "./SizeCombo";

interface NumberFieldProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "value"> {
  value: string | number;
  onChange?: (value: string) => void;
  numeric?: boolean;
  unit?: ReactNode;
  width?: number;
  /** Common values listed under the box (a type-or-pick size box): a kind from `lib/sizePresets.ts` or a list. */
  presets?: SizePresetKind | readonly number[];
  /** How a picked value is written, when that is not `onChange` (a field that commits on Enter or blur). */
  onPick?: (text: string) => void;
}

/** A caller that binds `value` to a number and writes on each keystroke it can parse would otherwise lose what is typed in between: "1." reads
 *  as 1, the box snapped back to "1" and the next key made 15 of 1.5; "-" and a first digit below the minimum vanished. So while the box has the
 *  focus it keeps the typed text, as long as `value` is that number or has not moved since (the caller refused the text). A value set from
 *  elsewhere (undo, a preset) shows at once, and a blur shows the value again. A caller that keeps the typed text itself (`useCommitDraft`)
 *  gets the text back as `value`, which ends this: its own refusals and reverts show at once. */
export function NumberField({ presets, onPick, unit, ...props }: NumberFieldProps) {
  const box = <NumberFieldBox {...props} />;
  const input = presets ? (
    <SizeCombo presets={presets} onPick={onPick ?? ((t) => props.onChange?.(t))} label={props["aria-label"]}>
      {box}
    </SizeCombo>
  ) : box;
  if (!unit) return input;
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
      {input}
      <span
        style={{
          fontFamily: "var(--font-ui)", fontVariantNumeric: "tabular-nums",
          fontSize: "var(--font-size-sm)",
          color: "var(--text-faint)",
        }}
      >
        {unit}
      </span>
    </span>
  );
}

function NumberFieldBox({
  value,
  onChange,
  numeric = true,
  width = 72,
  className,
  onBlur,
  ...rest
}: NumberFieldProps) {
  const [typed, setTyped] = useState<{ text: string; before: string } | null>(null);
  const given = String(value);
  if (typed !== null && given === typed.text) setTyped(null);
  const same = typed !== null && typed.text.trim() !== "" && given.trim() !== "" && Number(typed.text) === Number(given);
  const shown = typed !== null && (same || given === typed.before) ? typed.text : value;
  const input = (
    <input
      className={clsx("qz-input", numeric && "qz-num", className)}
      value={shown}
      onChange={(e) => {
        const text = e.target.value;
        if (e.target.ownerDocument.activeElement === e.target) setTyped({ text, before: given });
        onChange?.(text);
      }}
      onBlur={(e) => {
        setTyped(null);
        onBlur?.(e);
      }}
      style={{ width }}
      {...rest}
    />
  );
  return input;
}
