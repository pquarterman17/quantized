// "◇ Overlay these N" — plots grouped batch outputs together (one undo step,
// via plotSelectedTogether). Renders nothing below two outputs.

import { Button } from "../primitives";
import { plotSelectedTogether } from "../../lib/plotSelectedTogether";
import Icon from "../primitives/Icon";
import { DIAMOND } from "../../lib/glyphPathsPanels";

export default function OverlayOutputsButton({ ids }: { ids: readonly string[] }) {
  if (ids.length < 2) return null;
  return (
    <Button size="sm" onClick={() => void plotSelectedTogether(ids)} style={{ marginTop: 8, width: "100%" }}>
      <span><Icon d={DIAMOND} /> Overlay these {ids.length}</span>
    </Button>
  );
}
