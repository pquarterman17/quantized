// The two source lists of the Figure Page window (plot windows / saved figures, and the project's datasets): presentation
// only, split out of FigurePageView.tsx to keep it under the component ceiling.

import type { PanelSource } from "../../../lib/figurepageActions";
import { DATASET_DND } from "../../Library/dnd";
import { PANEL_SOURCE_MIME } from "./SlotGrid";
import Icon from "../../../lib/Icon";
import { BOX_PICK, DIAMOND, GRID, MENU, SINGLE } from "../../../lib/glyphPathsPanels";

const SOURCE_ICON: Record<PanelSource["kind"], string> = { figure: DIAMOND, figdoc: BOX_PICK, window: SINGLE, block: GRID };

const SOURCE_ROW: React.CSSProperties = {
  padding: "3px 6px",
  borderRadius: 4,
  border: "1px solid var(--border)",
  background: "var(--surface-1)",
  fontSize: 12,
  whiteSpace: "nowrap",
  overflow: "hidden",
  textOverflow: "ellipsis",
};

export function SourceList({
  heading,
  sources,
  onPick,
}: {
  heading: string;
  sources: PanelSource[];
  onPick: (s: PanelSource) => void;
}) {
  return (
    <>
      <label className="qzk-field-lbl">{heading}</label>
      {sources.length === 0 ? (
        <div style={{ fontSize: 12, color: "var(--text-faint)" }}>(none)</div>
      ) : (
        sources.map((src) => (
          <div
            key={`${src.kind}:${src.id}`}
            draggable
            onDragStart={(e) =>
              e.dataTransfer.setData(PANEL_SOURCE_MIME, JSON.stringify(src))
            }
            onClick={() => onPick(src)}
            title="Drag onto a slot, or click to assign"
            style={SOURCE_ROW}
          >
            <Icon d={SOURCE_ICON[src.kind]} />{" "}
            {src.name}
          </div>
        ))
      )}
    </>
  );
}

/** UX8-C: the Library's datasets as page sources (4 datasets used to offer
 *  1 source, its one open window). Click or drag onto a slot (DATASET_DND):
 *  either way the dataset is first bound to a plot window (useFigurePage's
 *  `assignDataset` / `assignDatasetTo`), which a raw PanelSource drop could not do. */
export function DatasetSourceList({ sources, onPick }: { sources: { id: string; name: string }[]; onPick: (id: string) => void }) {
  return (
    <>
      <label className="qzk-field-lbl">Datasets</label>
      {sources.length === 0 ? (
        <div style={{ fontSize: 12, color: "var(--text-faint)" }}>(none)</div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 4, maxHeight: 180, overflowY: "auto" }}>
          {sources.map((d) => (
            <button
              key={d.id}
              type="button"
              draggable
              onDragStart={(e) => {
                e.dataTransfer.setData(DATASET_DND, d.id);
                e.dataTransfer.effectAllowed = "copy";
              }}
              onClick={() => onPick(d.id)}
              title="Click to assign (opens a graph window for it if none shows it), or drag onto a slot"
              style={{ ...SOURCE_ROW, flexShrink: 0, color: "inherit", textAlign: "left", font: "inherit", fontSize: 12 }}
            >
              <Icon d={MENU} />{" "}
              {d.name}
            </button>
          ))}
        </div>
      )}
    </>
  );
}
