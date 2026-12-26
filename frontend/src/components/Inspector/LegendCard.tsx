// The Format panel's Legend card: the legend's on/off and corner, the same
// controls a selected legend shows in the Selection section. In "popup" mode the
// corner lives in the Legend popup.

import { objectEditorIsPopup } from "../../lib/objectEditorMode";
import Card from "../primitives/Card";
import LegendControls from "./LegendControls";

export default function LegendCard() {
  return (
    <Card title="Legend" defaultOpen={false}>
      <LegendControls corner={!objectEditorIsPopup()} />
    </Card>
  );
}
