import Icon from "../../primitives/Icon";
import { MINUS } from "../../../lib/glyphPaths";
// The × on a computed column's header: removes the formula column.

export default function RemoveFormulaButton({ onRemove }: { onRemove: () => void }) {
  return (
    <button
      className="qzk-col-x"
      title="remove computed column"
      aria-label="remove computed column"
      onClick={(e) => {
        e.stopPropagation();
        onRemove();
      }}
    >
      <Icon d={MINUS} />
    </button>
  );
}
