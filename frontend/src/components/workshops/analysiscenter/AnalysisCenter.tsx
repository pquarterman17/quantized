import { useEffect, useId, useMemo, useRef, useState } from "react";

import { count } from "../../../lib/plural";
import { ANALYSIS_CATEGORIES, analysisTools, type AnalysisCategory } from "../../../lib/analysisCenter";
import { useEscapeSurface } from "../../../lib/escapeStack";
import { isStatisticalResult } from "../../../lib/statisticalResultWorkspace";
import { useMapGate } from "../../../lib/useMapGate";
import { useAnalysisCenter } from "../../../store/analysisCenter";
import { analysisCenterActions, launchAnalysisCenterTool, openAnalysisResult } from "../../../store/analysisCenterRun";
import { useApp } from "../../../store/useApp";
import { Button } from "../../primitives";
import AnalysisResultsList from "./AnalysisResultsList";
import AnalysisSearchResults, { searchOptionId } from "./AnalysisSearchResults";
import AnalysisToolCard from "./AnalysisToolCard";
import StatisticalResultsWorkspace from "./StatisticalResultsWorkspace";
import { useAnalysisSearch } from "./centerSearch";
import "./analysisCenter.css";

type View = "recommended" | "recent" | "favorites" | "all" | "statistics" | "results";
const VIEWS: readonly { id: View; label: string }[] = [
  { id: "recommended", label: "Recommended" },
  { id: "recent", label: "Recent" },
  { id: "favorites", label: "Favorites" },
  { id: "all", label: "All tools" },
  { id: "statistics", label: "Statistics workspace" },
  { id: "results", label: "Existing results" },
];

export default function AnalysisCenter({ onClose, onBack }: { onClose: () => void; onBack: () => void }) {
  const dataset = useApp((state) => state.datasets.find((entry) => entry.id === state.activeId));
  const datasets = useApp((state) => state.datasets);
  const activeId = useApp((state) => state.activeId);
  const results = useApp((state) => state.analysisResults);
  const favorites = useAnalysisCenter((state) => state.favorites);
  const recent = useAnalysisCenter((state) => state.recent);
  const toggleFavorite = useAnalysisCenter((state) => state.toggleFavorite);
  const recordUse = useAnalysisCenter((state) => state.recordUse);
  const [view, setView] = useState<View>(dataset ? "recommended" : "all");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<AnalysisCategory | "all">("all");
  const [busyId, setBusyId] = useState<string | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const idBase = useId();
  const actions = useMemo(() => analysisCenterActions(), []);
  // Map-requiring tools (RSM, ROI cuts) read the lazy grid gate: warm it and
  // recompute when it resolves, so they are not shown unavailable on first open.
  const mapGate = useMapGate(dataset?.data);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- mapGate is not read but re-runs this once the lazy grid gate resolves
  const tools = useMemo(() => analysisTools(actions, dataset, datasets), [actions, dataset, datasets, mapGate]);

  useEscapeSurface("workspace", () => {
    onBack();
    return true;
  });

  useEffect(() => titleRef.current?.focus(), []);

  const rank = new Map(recent.map((id, index) => [id, index]));
  const visible = tools
    .filter((tool) => category === "all" || tool.category === category)
    .filter((tool) => view === "all" || view === "statistics" || view === "results" || (view === "recommended" ? tool.recommended : view === "favorites" ? favorites.includes(tool.action.id) : rank.has(tool.action.id)))
    .sort((a, b) => view === "recent" ? (rank.get(a.action.id) ?? 999) - (rank.get(b.action.id) ?? 999) : a.action.label.localeCompare(b.action.label));

  const launch = async (toolId: string): Promise<void> => {
    const tool = tools.find((entry) => entry.action.id === toolId);
    if (!tool?.available || busyId) return;
    setBusyId(toolId);
    try {
      await launchAnalysisCenterTool(tool, activeId, () => {
        recordUse(toolId);
        onClose();
      });
    } finally {
      setBusyId(null);
    }
  };

  // A non-empty query searches every tool and saved result, whatever the tab or
  // category; both are kept and come back when the query is cleared.
  const clearSearch = (): void => {
    setQuery("");
    searchRef.current?.focus();
  };
  const search = useAnalysisSearch({ tools, results, datasets, activeId, query, onLaunch: (id) => void launch(id), onOpenResult: openAnalysisResult, onClear: clearSearch });
  const found = search.toolItems.length + search.resultItems.length;

  return (
    <section className="qzk-analysis-center" aria-labelledby="analysis-center-title">
      <header className="qzk-analysis-head">
        <div>
          <div className="qzk-analysis-eyebrow">Workflow</div>
          <h1 id="analysis-center-title" ref={titleRef} tabIndex={-1}>Analysis Center</h1>
          <p>Find the right analysis; nothing runs until you open a tool.</p>
        </div>
        <div className="qzk-analysis-head-actions">
          <Button onClick={onBack}>Technique workflow</Button>
          <Button onClick={onClose}>Back to plot</Button>
        </div>
      </header>

      <div className="qzk-analysis-context" aria-label="Analysis context">
        <strong>{dataset ? dataset.name : "No worksheet selected"}</strong>
        <span>{dataset ? `${count(dataset.pending?.rows ?? Math.max(dataset.data.time.length, dataset.data.values.length), "row")} · ${count(dataset.data.labels.length, "column")}` : "Dataset-independent tools remain available."}</span>
        <p>{dataset ? `${dataset.pending ? "Preview loaded; full data will load before a tool opens. " : ""}Tools use the current worksheet and retain their existing plotted-channel, selected-row, and range defaults where supported.` : "Select a worksheet to enable data analysis and see compatibility reasons."}</p>
      </div>

      <div className="qzk-analysis-controls">
        <label className="qzk-analysis-search">
          <span>Search tools and results</span>
          <input
            ref={searchRef}
            value={query}
            role="combobox"
            aria-expanded={search.searching}
            aria-autocomplete="list"
            aria-controls={search.searching && found > 0 ? `${idBase}-list` : undefined}
            aria-activedescendant={search.searching && found > 0 ? searchOptionId(idBase, search.activeIndex) : undefined}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={search.onKeyDown}
            placeholder="e.g. peaks, PCA, reflectivity…"
          />
        </label>
        {!search.searching && view !== "results" && view !== "statistics" && (
          <label>
            <span>Category</span>
            <select className="qz-select" value={category} onChange={(event) => setCategory(event.target.value as AnalysisCategory | "all")}>
              <option value="all">All categories</option>
              {ANALYSIS_CATEGORIES.map((entry) => <option key={entry}>{entry}</option>)}
            </select>
          </label>
        )}
      </div>

      {/* A tab strip (UX menus audit N13): tablist/tab roles, aria-selected, and
          Left/Right/Home/End move between sections with a roving tabindex. */}
      {search.searching ? (
        <div className="qzk-analysis-scope" role="status">
          <span>
            Searching all tools and saved results · {search.toolItems.length} {search.toolItems.length === 1 ? "tool" : "tools"}, {search.resultItems.length} saved {search.resultItems.length === 1 ? "result" : "results"}.
            {" "}Your {VIEWS.find((entry) => entry.id === view)?.label} view returns when you clear the search.
          </span>
          {found > 0 && <Button size="sm" onClick={clearSearch}>Clear search</Button>}
        </div>
      ) : (
      <div className="qzk-analysis-tabs" role="tablist" aria-label="Analysis Center sections" onKeyDown={(event) => {
        const at = VIEWS.findIndex((entry) => entry.id === view);
        const next = event.key === "ArrowRight" ? (at + 1) % VIEWS.length : event.key === "ArrowLeft" ? (at + VIEWS.length - 1) % VIEWS.length
          : event.key === "Home" ? 0 : event.key === "End" ? VIEWS.length - 1 : -1;
        if (next < 0) return;
        event.preventDefault();
        setView(VIEWS[next]!.id);
        (event.currentTarget.children[next] as HTMLElement | undefined)?.focus();
      }}>
        {VIEWS.map((entry) => (
          <button key={entry.id} type="button" role="tab" aria-selected={view === entry.id} tabIndex={view === entry.id ? 0 : -1} className={view === entry.id ? "active" : ""} onClick={() => setView(entry.id)}>
            {entry.label}
            {entry.id === "favorites" && favorites.length > 0 ? ` (${favorites.length})` : ""}
            {entry.id === "statistics" && results.some(isStatisticalResult) ? ` (${results.filter(isStatisticalResult).length})` : ""}
            {entry.id === "results" && results.length > 0 ? ` (${results.length})` : ""}
          </button>
        ))}
      </div>
      )}

      {search.searching ? (
        <AnalysisSearchResults
          idBase={idBase}
          query={query}
          toolItems={search.toolItems}
          resultItems={search.resultItems}
          datasets={datasets}
          activeId={activeId}
          activeIndex={search.activeIndex}
          onOpen={search.open}
          onActivate={search.activate}
          onClear={clearSearch}
        />
      ) : view === "statistics" ? (
        <StatisticalResultsWorkspace
          tools={tools.filter((tool) => tool.category === "Statistics")}
          results={results}
          datasets={datasets}
          activeId={activeId}
          query={query}
          busyId={busyId}
          onLaunch={(toolId) => void launch(toolId)}
          onOpen={openAnalysisResult}
        />
      ) : view === "results" ? (
        <AnalysisResultsList results={results} datasets={datasets} activeId={activeId} query={query} onOpen={openAnalysisResult} />
      ) : visible.length > 0 ? (
        <div className="qzk-analysis-grid">
          {visible.map((tool) => (
            <AnalysisToolCard
              key={tool.action.id}
              tool={tool}
              favorite={favorites.includes(tool.action.id)}
              busy={busyId === tool.action.id}
              blocked={busyId !== null}
              onFavorite={() => toggleFavorite(tool.action.id)}
              onOpen={() => void launch(tool.action.id)}
            />
          ))}
        </div>
      ) : (
        <div className="qzk-analysis-empty">
          {view === "recommended" ? "No tools can be recommended from the worksheet's declared technique and structure. Browse All tools to choose explicitly." :
            view === "recent" ? "Tools you open from this center will appear here." :
              view === "favorites" ? "Use the star on a tool to keep it here." : "No tools match this category."}
        </div>
      )}
    </section>
  );
}
