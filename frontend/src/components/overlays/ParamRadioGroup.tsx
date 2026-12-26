// The "radio" ParamField kind: every choice visible at once, each with its one-line consequence under it
// (a select hides what each option does behind a dropdown). A disabled choice stays listed with its reason.
// Used by ParamFields.tsx, so it lives in the same lazy dialog chunk and adds nothing to the eager bundle.

import { useId } from "react";

import type { ParamField } from "../../lib/params";

export function ParamRadioGroup({ field, value, labelId, autoFocus, onChange }: {
  field: ParamField;
  value: string;
  labelId: string;
  autoFocus: boolean;
  onChange: (v: string) => void;
}) {
  const name = useId();
  return (
    <div role="radiogroup" aria-labelledby={labelId} style={{ display: "flex", flexDirection: "column", gap: 6, flex: 1 }}>
      {(field.options ?? []).map((o, i) => {
        const why = field.disabledOptions?.[o];
        const hint = field.optionHints?.[o];
        const noteId = `${name}-note-${i}`; // by index: an option value may contain spaces, and aria-describedby is a space-separated id list
        return (
          <label key={o} className="qz-check" style={{ display: "flex", alignItems: "flex-start", gap: 6, minHeight: 24, /* target size, WCAG 2.5.8 */ opacity: why !== undefined ? 0.6 : 1 }} title={why}>
            <input
              type="radio"
              name={name}
              value={o}
              checked={value === o}
              disabled={why !== undefined}
              autoFocus={autoFocus && value === o}
              aria-describedby={hint || why ? noteId : undefined}
              onChange={() => { if (why === undefined) onChange(o); }}
            />
            <span style={{ display: "flex", flexDirection: "column" }}>
              <span>{field.optionLabels?.[o] ?? o}</span>
              {(hint || why) && (
                <small id={noteId} style={{ opacity: 0.75 }}>
                  {why !== undefined ? `Unavailable: ${why}` : hint}
                </small>
              )}
            </span>
          </label>
        );
      })}
    </div>
  );
}
