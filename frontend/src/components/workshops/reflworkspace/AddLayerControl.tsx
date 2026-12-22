// Model pane: the always-visible add control under the layer table. One button today; it is its own component so it
// can become a small menu (Layer / Superlattice) later without touching the table.

import { Button } from "../../primitives";

export default function AddLayerControl({ onAddLayer }: { onAddLayer: () => void }) {
  return (
    <Button size="sm" onClick={onAddLayer} title="Add a layer after the selected one (before the substrate if none is)">
      + Add layer
    </Button>
  );
}
