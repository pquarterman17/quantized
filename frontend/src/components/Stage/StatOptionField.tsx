// A numeric Stat option field that says WHY it refused a value. The text is a draft committed once on
// Enter or blur (`useCommitDraft`); a value the option's rule refuses (`lib/statOptionRules`) leaves the
// stored option untouched, snaps the field back to it and shows the reason beside the field, so the field
// and the figure never disagree. The reason clears on the next keystroke or accepted commit, when focus
// moves into ANOTHER option field (only the field being edited keeps a message, pass 28 C1) and when focus leaves
// the field after an Enter refusal (the field holds its valid value again, wave 34 C6).

import { useEffect, useState } from "react";

import { plainNumber } from "../../lib/statOptionRules";
import { NumberField } from "../primitives/NumberField";
import { useCommitDraft } from "../primitives/useCommitDraft";
import { isHtml } from "../../lib/ownDocument";

export default function StatOptionField({
  value, onValue, refusal, label, width = 56, disabled, required = false, placeholder,
}: {
  value: number | undefined;
  /** `undefined`: the field was cleared (never sent when `required`). */
  onValue: (v: number | undefined) => void;
  /** The reason a number is refused, or null (one of `lib/statOptionRules`). */
  refusal: (n: number) => string | null;
  label: string;
  width?: number;
  disabled?: boolean;
  required?: boolean;
  /** What the field gives while blank (a rule's own value). */
  placeholder?: string;
}) {
  const [reason, setReason] = useState<string | null>(null);
  const reject = (why: string) => (setReason(why), null);
  useEffect(() => {
    if (!reason) return;
    const away = (e: FocusEvent) => {
      const t = e.target;
      if (isHtml(t, "input") && t.dataset.statOption && t.getAttribute("aria-label") !== label) setReason(null);
    };
    document.addEventListener("focusin", away);
    return () => document.removeEventListener("focusin", away);
  }, [reason, label]);
  const commit = (text: string): string | null => {
    if (text.trim() === "") {
      if (required) return reject("enter a number");
      setReason(null);
      if (value !== undefined) onValue(undefined);
      return "";
    }
    const n = plainNumber(text);
    if (!Number.isFinite(n)) return reject(`"${text.trim()}" is not a number`);
    const why = refusal(n);
    if (why) return reject(`${text.trim()}: ${why}`);
    setReason(null);
    if (n !== value) onValue(n);
    return String(n);
  };
  const { text, inputProps } = useCommitDraft(value === undefined ? "" : String(value), commit);
  // A reason that was already showing when focus leaves is over: the field has held its valid value since it snapped back
  // (an Enter refusal), so nothing is left to explain. A refusal made BY this blur keeps its reason (the commit sets it).
  const leave: typeof inputProps.onBlur = (e) => {
    const had = reason !== null;
    inputProps.onBlur(e);
    if (had) setReason(null);
  };
  return (
    <>
      <NumberField
        value={text} width={width} aria-label={label} data-stat-option="1" disabled={disabled} placeholder={placeholder} step="any" aria-invalid={reason ? true : undefined}
        onFocus={inputProps.onFocus} onBlur={leave} onKeyDown={inputProps.onKeyDown}
        onChange={(t) => (setReason(null), inputProps.onChange(t))}
      />
      {reason && <span role="alert" style={{ color: "var(--danger, #d33)", fontSize: 10 }}>{reason}</span>}
    </>
  );
}
