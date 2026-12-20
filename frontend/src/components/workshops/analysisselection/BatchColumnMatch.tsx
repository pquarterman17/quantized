// "Match columns by: name (default) / position" for a batch over several worksheets: how every worksheet after the
// first is bound to the first one's X / Y / error columns (lib/analysisSelectionBind.ts). Position still compares units.

import type { MatchBy } from "../../../lib/columnMatch";
import { Select } from "../../primitives";

export default function BatchColumnMatch({ value, onChange, disabled }: { value: MatchBy; onChange: (m: MatchBy) => void; disabled?: boolean }) {
  return (
    <label className="qzk-field-lbl" style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 4 }}>
      Match columns by
      <Select
        aria-label="Match columns by (batch worksheets)"
        title="name: every worksheet must have the first worksheet's X, Y and error columns by name and unit, or it is listed with the reason and not analysed. position: the first worksheet's column positions, names not compared (units still are)"
        options={[{ value: "name", label: "name (default)" }, { value: "position", label: "position" }]}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value === "position" ? "position" : "name")}
      />
    </label>
  );
}
