// The reflectometry workspace: a header (title, status, Undo, Reset, Run fit), the data and the sample on the left in two tabs, the
// plots on the right, a divider between them. The left side folds away and comes back; its tab, width and folding are
// remembered. In a narrow window the plots are on top and the tabs below. Nothing floats over a plot.
// All wiring lives in useReflWsSession; this file only lays the panes out.

import { useEffect, useRef, useState, type KeyboardEvent } from "react";

import { useEscapeSurface } from "../../../lib/escapeStack";
import { useReflWorkspace } from "../../../store/reflWorkspace";
import { useReflWsLayout, type WsTab } from "../../../store/reflWsLayout";
import { useReflWsView } from "../../../store/reflWsView";
import DataTab from "./DataTab";
import LeftDivider from "./LeftDivider";
import RightDivider from "./RightDivider";
import PlotsPane from "./PlotsPane";
import ReflWsHeader from "./ReflWsHeader";
import SampleTab from "./SampleTab";
import SldPane from "./SldPane";
import WsNotices from "./WsNotices";
import { LayerCheckContext } from "./LayerCheckContext";
import { undo } from "./reflWsUndo";
import { useDreamEstimate } from "./useDreamEstimate";
import { useReflWsStrip } from "./useReflWsStrip";
import { useReflWsSession } from "./useReflWsSession";
import "./reflWorkspace.css";

const TABS: { id: WsTab; label: string }[] = [
  { id: "data", label: "Data" },
  { id: "sample", label: "Sample" },
];

/** A field that edits text keeps its own Ctrl+Z. */
const editsText = (t: EventTarget): boolean => {
  const el = t as HTMLElement;
  return el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable === true;
};

export default function ReflWorkspace({ onClose, hosted = false }: { onClose: () => void; hosted?: boolean }) {
  const s = useReflWsSession();
  const selectedLayerId = useReflWorkspace((st) => st.selectedLayerId);
  const selectLayer = useReflWorkspace((st) => st.selectLayer);
  const chosen = useReflWorkspace((st) => st.selectedSample);
  const magUnit = useReflWsView((st) => st.magUnit);
  const setMagUnit = useReflWsView((st) => st.setMagUnit);
  const tab = useReflWsLayout((st) => st.tab);
  const setTab = useReflWsLayout((st) => st.setTab);
  const width = useReflWsLayout((st) => st.width);
  const folded = useReflWsLayout((st) => st.folded);
  // A window never closes on Escape; the Stage tab does, like the other workspaces.
  useEscapeSurface("workspace", () => {
    if (hosted) return false;
    onClose();
    return true;
  });
  const { model, run } = s;
  // The status chip is the workspace header's, drawn by the results pane that owns its messages.
  const [chipHost, setChipHost] = useState<HTMLElement | null>(null);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const gridRef = useRef<HTMLDivElement>(null);
  const rightRef = useRef<HTMLDivElement>(null);
  const sldHeight = useReflWsLayout((st) => st.sldHeight);
  const leftRef = useRef<HTMLDivElement>(null);
  // A finished fit puts its results at the top of the Sample tab (the plots never move).
  const wasBusy = useRef(false);
  useEffect(() => {
    if (wasBusy.current && !run.busy) leftRef.current?.querySelector('[data-testid="ws-results"]')?.scrollIntoView?.({ block: "start" });
    wasBusy.current = run.busy;
  }, [run.busy]);
  const why = s.problems[0] ?? null;
  const strips = useReflWsStrip(s.model, s.drawn.live, s.drawn.saved, chosen);
  const shown = (s.showingLive ? (run.history.records.find((r) => r.id === run.liveRecord?.id) ?? run.liveRecord) : run.history.selected) ?? null;
  const estimate = useDreamEstimate({ enabled: optionsOpen && run.dreamAfter, plan: s.plan, weighting: s.weighting, datasets: s.datasets, resolve: s.resolveDataset, settings: run.dream.settings });
  const onKey = (e: KeyboardEvent): void => {
    const k = e.key.toLowerCase();
    if (!(e.ctrlKey || e.metaKey) || (k !== "z" && k !== "y") || editsText(e.target)) return;
    e.preventDefault(); // the undo and redo keys stop here: they never reach the plot behind (store/undoRoute.ts)
    if (k === "z" && !e.shiftKey && !run.busy) undo();
  };

  return (
    <LayerCheckContext.Provider value={{ plan: s.plan, reduced: run.result && !run.stale ? (run.result.reduced_chi2 ?? null) : s.startingChi2, fitReduced: run.result && !run.stale ? (run.result.reduced_chi2 ?? null) : null }}>
    <section className="qzk-wsw" tabIndex={-1} aria-labelledby="refl-ws-title" onKeyDown={onKey}>
      <ReflWsHeader
        hosted={hosted}
        onClose={onClose}
        run={run}
        canRun={s.problems.length === 0 && !run.busy}
        why={why}
        hasModel={!!model}
        startingChi2={s.startingChi2}
        setChipHost={setChipHost}
        estimate={estimate}
        onOptions={setOptionsOpen}
      />
      {model && <WsNotices problems={s.problems} run={run} shown={shown} names={s.ctx} />}
      {!model ? (
        <div className="qzk-wsd-note" style={{ padding: 16 }}>Loading the materials…</div>
      ) : (
        <div className="qzk-wsw-main">
          <div className="qzk-wsw-grid" ref={gridRef} data-folded={folded} style={{ ["--qzk-left" as string]: `${width}px` }}>
            <div className="qzk-wsw-left" ref={leftRef} hidden={folded} aria-label="data and sample">
              <div className="qzk-wsw-tabs" role="tablist" aria-label="Data and sample">
                {TABS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    id={`ws-tab-${t.id}`}
                    aria-selected={tab === t.id}
                    aria-controls={`ws-panel-${t.id}`}
                    className={`qzk-wsw-tab-btn${tab === t.id ? " qzk-wsw-tab-on" : ""}`}
                    onClick={() => setTab(t.id)}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <div className="qzk-wsw-panel" role="tabpanel" id="ws-panel-data" aria-labelledby="ws-tab-data" hidden={tab !== "data"}>
                <DataTab model={model} datasets={s.datasets} settings={s.settings} lambda={s.lambda} scaleNote={s.scaleNote} edits={s.dataEdits} />
              </div>
              <div className="qzk-wsw-panel" role="tabpanel" id="ws-panel-sample" aria-labelledby="ws-tab-sample" hidden={tab !== "sample"}>
                <SampleTab s={s} model={model} chipHost={chipHost} selectedLayerId={selectedLayerId} />
              </div>
            </div>
            <LeftDivider gridRef={gridRef} leftRef={leftRef} />
            <div className="qzk-wsw-rightbox">
              <div className="qzk-wsw-right" ref={rightRef} data-sldh={sldHeight ?? undefined} style={sldHeight ? ({ ["--qzk-sld-h" as string]: `${sldHeight}px` }) : undefined}>
                <div className="qzk-wsw-plots">
                  <PlotsPane input={s.plotInput} />
                </div>
                <RightDivider rightRef={rightRef} />
                <div className="qzk-wsw-sld">
                  <SldPane input={s.plotInput} strips={strips} selectedLayerId={selectedLayerId} onSelectLayer={selectLayer} chosen={chosen} unit={magUnit} onUnit={setMagUnit} model={s.modelOnShow && !run.busy ? model : null} />
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
    </LayerCheckContext.Provider>
  );
}
