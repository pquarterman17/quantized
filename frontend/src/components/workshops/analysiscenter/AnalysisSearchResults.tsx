import type { AnalysisResult } from "../../../lib/analysisResult";
import type { Dataset } from "../../../lib/types";
import { fmtWhen } from "../../../lib/locale";
import { Badge, Button } from "../../primitives";
import type { SearchItem } from "./centerSearch";
import "./analysisCenter.css";

interface Props {
  /** Prefix for option ids; the search field points at the active one. */
  idBase: string;
  query: string;
  toolItems: readonly SearchItem[];
  resultItems: readonly SearchItem[];
  datasets: readonly Dataset[];
  activeId: string | null;
  activeIndex: number;
  onOpen: (item: SearchItem) => void;
  onActivate: (item: SearchItem) => void;
  onClear: () => void;
}

export const searchOptionId = (idBase: string, index: number): string => `${idBase}-opt-${index}`;

function ResultMeta({ result, datasets, activeId }: { result: AnalysisResult; datasets: readonly Dataset[]; activeId: string | null }) {
  const names = new Map(datasets.map((dataset) => [dataset.id, dataset.name]));
  const sources = result.sources.map((source) => names.get(source.datasetId) ?? "Missing worksheet").join(", ") || "No source worksheet";
  const current = result.sources.some((source) => source.datasetId === activeId);
  return (
    <>
      <span className="qzk-analysis-opt-meta">Saved result · {result.producer.label} · {sources} · {fmtWhen(new Date(result.updatedAt ?? result.createdAt))}</span>
      {current && <Badge tone="accent">Current worksheet</Badge>}
      {result.stale && <Badge tone="warn">Stale</Badge>}
    </>
  );
}

export default function AnalysisSearchResults({ idBase, query, toolItems, resultItems, datasets, activeId, activeIndex, onOpen, onActivate, onClear }: Props) {
  if (toolItems.length + resultItems.length === 0) {
    return (
      <div className="qzk-analysis-empty" role="status">
        <p>No tools or saved results match “{query.trim()}”.</p>
        <Button size="sm" onClick={onClear}>Clear search</Button>
      </div>
    );
  }
  const group = (label: string, items: readonly SearchItem[], offset: number) => items.length > 0 && (
    <div role="group" aria-label={label} className="qzk-analysis-opt-group">
      <div className="qzk-analysis-opt-group-head" aria-hidden="true">{label} <small>{items.length}</small></div>
      {items.map((item, i) => {
        const index = offset + i;
        const tool = item.kind === "tool" ? item.tool : null;
        const disabled = tool ? !tool.available : false;
        return (
          <div
            key={item.key}
            id={searchOptionId(idBase, index)}
            role="option"
            aria-selected={index === activeIndex}
            aria-disabled={disabled || undefined}
            className={`qzk-analysis-opt${index === activeIndex ? " active" : ""}${disabled ? " unavailable" : ""}`}
            onMouseDown={(event) => event.preventDefault() /* keep focus in the search field */}
            onMouseEnter={() => onActivate(item)}
            onClick={() => onOpen(item)}
          >
            <span className="qzk-analysis-opt-name">{tool ? tool.action.label.replace(/…$/, "") : item.kind === "result" ? item.result.name : item.kind === "sheet" ? item.hit.name : ""}</span>
            {tool ? (
              <>
                <span className="qzk-analysis-opt-meta">Tool · {tool.category}</span>
                {tool.recommended && <Badge tone="accent">Recommended</Badge>}
                {tool && disabled && <span className="qzk-analysis-opt-need">Needs {tool.requiredInputs}.{tool.unavailableReason?.includes(tool.requiredInputs) ? "" : ` ${tool.unavailableReason ?? ""}`}</span>}
              </>
            ) : item.kind === "result" ? (
              <ResultMeta result={item.result} datasets={datasets} activeId={activeId} />
            ) : item.kind === "sheet" ? (
              <span className="qzk-analysis-opt-meta">Saved result · {item.hit.type}{item.hit.source ? ` · ${item.hit.source}` : ""}</span>
            ) : null}
          </div>
        );
      })}
    </div>
  );
  return (
    <div id={`${idBase}-list`} role="listbox" aria-label="Search results" className="qzk-analysis-opts">
      {group("Tools", toolItems, 0)}
      {group("Saved results", resultItems, toolItems.length)}
    </div>
  );
}
