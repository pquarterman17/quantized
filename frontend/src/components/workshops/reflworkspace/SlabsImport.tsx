// Reflectometry workspace: "Load layers from refl1d slabs". Nothing changes until a file is picked; a
// file the parser cannot map changes nothing. The layers replace the model's (neutron SLDs), the data
// bindings stay.

import { useRef, useState } from "react";

import type { SldPreset } from "../../../lib/types";
import type { WsModel } from "./reflWsTypes";
import { fromSlabsText } from "./reflWsFromLegacy";
import { Button } from "../../primitives/ButtonSelect";

export default function SlabsImport({
  label = "Load layers from refl1d slabs",
  radiation = "neutron",
  presets,
  onLoad,
}: {
  label?: string;
  radiation?: "xray" | "neutron";
  presets: SldPreset[];
  /** The model the file describes (its layers are a first or a second stack). */
  onLoad: (loaded: WsModel) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  async function pick(file: File | undefined): Promise<void> {
    if (!file) return;
    const res = fromSlabsText(await file.text(), radiation, presets);
    if ("error" in res) return setMessage({ text: `${file.name}: ${res.error}`, error: true });
    onLoad(res.model);
    setMessage({ text: `${file.name}: ${res.note}`, error: false });
  }
  return (
    <div className="qzk-wsm" aria-label="refl1d slabs">
      <Button type="button" title="Reads a refl1d slabs file (*-slabs.dat) as the layer model; nothing changes until you pick a file." onClick={() => input.current?.click()}>
        {label}
      </Button>
      <input
        ref={input}
        type="file"
        accept=".dat,.txt"
        aria-label={label}
        hidden
        onChange={(e) => {
          void pick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {message && (
        <div className={message.error ? "qzk-wsd-note qzk-wsd-bad" : "qzk-wsd-note"} role={message.error ? "alert" : "note"}>
          {message.text}
        </div>
      )}
    </div>
  );
}
