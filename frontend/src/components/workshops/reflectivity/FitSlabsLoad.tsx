// Reflectivity fit — "Load layers from refl1d slabs": an option, nothing changes until a file is picked.
// The text is read in the browser and parsed by reflSlabsImport.ts; a file it cannot map changes nothing.

import { useRef, useState } from "react";

import { Button } from "../../primitives";
import { parseSlabs } from "./reflSlabsImport";
import type { ModelLayer } from "./useReflectivity";

export default function FitSlabsLoad({
  label,
  disabled,
  onLoad,
}: {
  label: string;
  disabled: boolean;
  onLoad: (layers: ModelLayer[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  async function pick(file: File | undefined): Promise<void> {
    if (!file) return;
    const res = parseSlabs(await file.text());
    if ("error" in res) return setMessage({ text: `${file.name}: ${res.error}`, error: true });
    onLoad(res.layers);
    setMessage({ text: `${file.name}: ${res.note}`, error: false });
  }
  return (
    <div style={{ marginTop: 6 }}>
      <Button size="sm" disabled={disabled} onClick={() => input.current?.click()} title="Reads a refl1d slabs file (*-slabs.dat) into the layer table below, and nothing changes until you pick a file.">
        {label}
      </Button>
      <input
        ref={input}
        type="file"
        accept=".dat,.txt"
        aria-label={label}
        style={{ display: "none" }}
        onChange={(e) => {
          void pick(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {message && (
        <div className="qzk-ds-meta qzk-msg" role={message.error ? "alert" : "note"} style={{ marginTop: 4, color: message.error ? "var(--danger)" : "var(--text-dim)" }}>
          {message.text}
        </div>
      )}
    </div>
  );
}
