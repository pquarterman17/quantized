// A required number field of the "Draw as histogram" block that says WHY it refused a value: a draft committed on Enter or blur
// (`useCommitDraft`), a refused value snaps back and shows the reason beside the field. The popup's own small twin of the Stat
// toolbar's `StatOptionField`, kept separate so the popup and the stage do not share one more lazy chunk (the bundle's preload map).

import { useState } from "react";

import { NumberField } from "../../../primitives/NumberField";
import { useCommitDraft } from "../../../primitives/useCommitDraft";

const PLAIN = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;

export default function HistField({ value, onValue, refusal, label }: {
  value: number;
  onValue: (v: number) => void;
  /** The reason a number is refused, or null. */
  refusal: (n: number) => string | null;
  label: string;
}) {
  const [reason, setReason] = useState<string | null>(null);
  const reject = (why: string) => (setReason(why), null);
  const commit = (text: string): string | null => {
    const t = text.trim();
    if (!PLAIN.test(t)) return reject(t === "" ? "enter a number" : `"${t}" is not a number`);
    const n = Number(t);
    const why = refusal(n);
    if (why) return reject(`${t}: ${why}`);
    setReason(null);
    if (n !== value) onValue(n);
    return String(n);
  };
  const { text, inputProps } = useCommitDraft(String(value), commit);
  return (
    <>
      <NumberField
        value={text} width={56} aria-label={label} step="any" aria-invalid={reason ? true : undefined}
        onFocus={inputProps.onFocus} onBlur={inputProps.onBlur} onKeyDown={inputProps.onKeyDown}
        onChange={(t) => (setReason(null), inputProps.onChange(t))}
      />
      {reason && <span role="alert" style={{ color: "var(--danger, #d33)", fontSize: 10 }}>{reason}</span>}
    </>
  );
}
