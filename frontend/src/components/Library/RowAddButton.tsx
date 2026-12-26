// The "+" on a Library row (GUI_REDESIGN_PLAN 5.5): "Add to current graph"
// (lib/addToGraph) without opening the row menu. Shown on hover and keyboard
// focus, always in the accessibility tree. When it cannot add it says why, in
// its tooltip and on click, rather than going dead.

import { addToCurrentGraph, addToGraphBlock } from "../../lib/addToGraph";
import { stateNow } from "../../store/importNow";
import { useApp, type AppState } from "../../store/useApp";
import { Button } from "../primitives/ButtonSelect";
import Icon from "../primitives/Icon";
import { PLUS } from "../../lib/glyphPaths";

interface Props {
  /** The datasets this row stands for. */
  ids: (s: AppState) => string[];
  /** The row's name, for the button's accessible name. */
  name: string;
  tabIndex?: number;
}

export default function RowAddButton({ ids, name, tabIndex }: Props) {
  const why = useApp((s) => addToGraphBlock(ids(s)));
  const label = `Add ${name} to current graph`;
  return (
    <Button
      type="button"
      variant="bare"
      className="qzk-add-btn"
      tabIndex={tabIndex}
      aria-label={label}
      aria-disabled={why !== null || undefined}
      title={why ?? "Add to current graph"}
      onClick={(e) => {
        e.stopPropagation();
        addToCurrentGraph(ids(stateNow()));
      }}
      onDoubleClick={(e) => e.stopPropagation()}
    >
      <Icon d={PLUS} />
    </Button>
  );
}
