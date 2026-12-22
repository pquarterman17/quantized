// Reflectometry workspace: which standard errors the fit shows and reports. A view choice (remembered): the fit itself computes both.

import { ERROR_CONVENTIONS, ERROR_LABEL, ERROR_SENTENCE } from "../../../lib/reflErrors";
import { useReflWsView } from "../../../store/reflWsView";
import { SegmentedControl } from "../../primitives/SegmentedControl";

export default function ErrorsOption() {
  const errors = useReflWsView((s) => s.errors);
  const set = useReflWsView((s) => s.setErrors);
  return (
    <div className="qzk-wsw-runopts-errors" role="group" aria-label="errors">
      <label className="qzk-field-lbl">Errors</label>
      <span title={ERROR_SENTENCE[errors]}>
        <SegmentedControl options={ERROR_CONVENTIONS.map((c) => ({ value: c, label: ERROR_LABEL[c] }))} value={errors} onChange={set} />
      </span>
    </div>
  );
}
