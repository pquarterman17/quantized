// Model pane: the always-visible add control under the layer table. "+ Add layer" opens a menu in line with the buttons (nothing
// floats over the plots): Layer adds a row as it always did, Superlattice opens the period form, and "Layers from a refl1d slabs
// file" reads a file as the layer model (nothing changes until a file is picked; one the parser cannot map changes nothing).

import { useRef, useState } from "react";

import { Button } from "../../primitives";
import type { SldPreset } from "../../../lib/types";
import { fromSlabsText } from "./reflWsFromLegacy";
import type { WsModel } from "./reflWsTypes";
import Icon from "../../primitives/Icon";
import { CHEVRON_DOWN, PLUS } from "../../../lib/glyphPaths";

export interface SlabsLoad {
  radiation: "xray" | "neutron";
  presets: SldPreset[];
  /** The model the file describes. */
  onLoad: (loaded: WsModel) => void;
}

export const SLABS_LABEL = "Load layers from refl1d slabs";

export default function AddLayerControl({ onAddLayer, onSuperlattice, slabs }: { onAddLayer: () => void; onSuperlattice?: () => void; slabs?: SlabsLoad }) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  async function pick(file: File | undefined): Promise<void> {
    if (!file || !slabs) return;
    const res = fromSlabsText(await file.text(), slabs.radiation, slabs.presets);
    if ("error" in res) return setMessage({ text: `${file.name}: ${res.error}`, error: true });
    slabs.onLoad(res.model);
    setMessage({ text: `${file.name}: ${res.note}`, error: false });
  }
  const file = slabs && (
    <input
      ref={input}
      type="file"
      accept=".dat,.txt"
      aria-label={SLABS_LABEL}
      hidden
      onChange={(e) => {
        void pick(e.target.files?.[0]);
        e.target.value = "";
      }}
    />
  );
  const note = message && (
    <span className={message.error ? "qzk-wsd-note qzk-wsd-bad" : "qzk-wsd-note"} role={message.error ? "alert" : "note"}>
      {message.text}
    </span>
  );
  if (!onSuperlattice) {
    return (
      <>
        <Button size="sm" onClick={onAddLayer} title="Add a layer after the selected one (before the substrate if none is)">
          <span><Icon d={PLUS} /> Add layer</span>
        </Button>
        {file}
        {note}
      </>
    );
  }
  const pickItem = (go: () => void) => () => {
    setOpen(false);
    go();
  };
  return (
    <span className="qzk-ws-addmenu" onKeyDown={(e) => e.key === "Escape" && open && (e.stopPropagation(), setOpen(false))}>
      <Button size="sm" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)} title="Add a layer, or a repeated stack of layers, after the selected one (before the substrate if none is)">
        <span><Icon d={PLUS} /> Add layer <Icon d={CHEVRON_DOWN} /></span>
      </Button>
      {open && (
        <span className="qzk-ws-menu" role="menu" aria-label="Add">
          <Button size="sm" role="menuitem" onClick={pickItem(onAddLayer)} title="One new layer">
            Layer
          </Button>
          <Button size="sm" role="menuitem" onClick={pickItem(onSuperlattice)} title="A short stack of layers repeated many times">
            Superlattice
          </Button>
          {slabs && (
            <Button size="sm" role="menuitem" onClick={pickItem(() => input.current?.click())} title="Read a refl1d slabs file (*-slabs.dat) as the layer model; nothing changes until you pick a file">
              From a refl1d slabs file…
            </Button>
          )}
        </span>
      )}
      {file}
      {note}
    </span>
  );
}
