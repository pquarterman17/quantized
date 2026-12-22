// Model pane: the always-visible add control under the layer table. "+ Add layer" opens a two-item menu in line with
// the buttons (nothing floats over the plots): Layer adds a row as it always did, Superlattice opens the period form.

import { useState } from "react";

import { Button } from "../../primitives";

export default function AddLayerControl({ onAddLayer, onSuperlattice }: { onAddLayer: () => void; onSuperlattice?: () => void }) {
  const [open, setOpen] = useState(false);
  if (!onSuperlattice) {
    return (
      <Button size="sm" onClick={onAddLayer} title="Add a layer after the selected one (before the substrate if none is)">
        + Add layer
      </Button>
    );
  }
  const pick = (go: () => void) => () => {
    setOpen(false);
    go();
  };
  return (
    <span className="qzk-ws-addmenu" onKeyDown={(e) => e.key === "Escape" && open && (e.stopPropagation(), setOpen(false))}>
      <Button size="sm" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)} title="Add a layer, or a repeated stack of layers, after the selected one (before the substrate if none is)">
        + Add layer ▾
      </Button>
      {open && (
        <span className="qzk-ws-menu" role="menu" aria-label="Add">
          <Button size="sm" role="menuitem" onClick={pick(onAddLayer)} title="One new layer">
            Layer
          </Button>
          <Button size="sm" role="menuitem" onClick={pick(onSuperlattice)} title="A short stack of layers repeated many times">
            Superlattice
          </Button>
        </span>
      )}
    </span>
  );
}
