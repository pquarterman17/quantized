// Pie / doughnut workshop — view. Pick the label column and one value column
// per ring, and the hole (0 = a pie); the preview is the route's own PNG
// render of the exact request Export sends (calc/figure_pie.py). Opened by an
// applied Origin pie / doughnut figure (io/origin_project/opju_pie.py). Thin:
// the picks, request and preview live in usePie; the title/format/export row
// and the preview image are the ternary panel's AuxFigureFrame.

import { openFigureDialog } from "../../../store/figureDialogs";
import { releasePagePie } from "../../../lib/piePending";
import { wedgeAt } from "../../../lib/pieOptions";
import ToolWindow from "../../overlays/ToolWindow";
import { Button, Select } from "../../primitives";
import ToolInputSummary from "../analysisselection/ToolInputSummary";
import AuxFigureFrame from "../ternary/AuxFigureFrame";
import { useAuxFigureStore } from "../ternary/auxFigureStore";
import { usePie } from "./usePie";
import Icon from "../../../lib/Icon";
import { PLUS } from "../../../lib/glyphPaths";

const close = () => {
  releasePagePie();
  useAuxFigureStore.setState({ pieOpen: false });
};

export default function PiePanel() {
  const p = usePie();
  // the label columns by name, a text X and the text columns beside the channels included; a ring takes numbers only
  const colOptions = p.columns.map((c) => ({ value: String(c.index), label: c.label }));
  const ringOptions = p.valueColumns.filter((c) => c.index >= 0).map((c) => ({ value: String(c.index), label: c.label }));
  const many = p.picks.values.length > 1;
  const edit = (slice: number | null) => openFigureDialog({ kind: "pie", labels: p.labels, keys: p.keys, colors: p.colors, slice });
  // The preview's pixels are the image's own: scale the click from the shown size to the picture's.
  const onPreviewDoubleClick = (e: React.MouseEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    const box = img.getBoundingClientRect();
    if (!box.width || !img.naturalWidth) return;
    const k = img.naturalWidth / box.width;
    edit(wedgeAt(p.wedges, (e.clientX - box.left) * k, (e.clientY - box.top) * k)?.index ?? null);
  };

  return (
    <ToolWindow id="pie" title="Pie chart" width={560} onClose={close}>
      {!p.hasData ? (
        <div className="qzk-helptext" style={{ color: "var(--text-faint)" }}>
          Select a dataset with a value column.
        </div>
      ) : (
        <>
          <ToolInputSummary noX load={false} ignoreRowRange columns={[...(p.picks.labels >= -1 ? [p.picks.labels] : []), ...p.picks.values]} />
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 8 }}>
            <div style={{ flex: 1, minWidth: 120 }}>
              <label className="qzk-field-lbl">Labels</label>
              <Select
                aria-label="Labels"
                options={colOptions}
                value={String(p.picks.labels)}
                onChange={(e) => p.setLabels(Number(e.target.value))}
              />
            </div>
            {p.picks.values.map((v, k) => (
              <div key={k} style={{ flex: 1, minWidth: 120 }}>
                <label className="qzk-field-lbl">{many ? `Ring ${k + 1}` : "Values"}</label>
                <Select
                  aria-label={many ? `Ring ${k + 1}` : "Values"}
                  options={many ? [...ringOptions, { value: "", label: "remove" }] : ringOptions}
                  value={String(v)}
                  onChange={(e) => p.setRing(k, e.target.value === "" ? null : Number(e.target.value))}
                />
              </div>
            ))}
            <div style={{ flex: 1, minWidth: 180, whiteSpace: "nowrap" }}>
              <label className="qzk-field-lbl">Hole</label>
              <input
                type="range"
                aria-label="Hole"
                min={0}
                max={0.8}
                step={0.05}
                value={p.picks.hole}
                onChange={(e) => p.setHole(Number(e.target.value))}
              />
              <span style={{ fontFamily: "var(--font-ui)", fontVariantNumeric: "tabular-nums" }}> {Math.round(p.picks.hole * 100)} %</span>
            </div>
            <Button size="sm" onClick={p.addRing}>
              <span><Icon d={PLUS} label="Add" /> Ring</span>
            </Button>
            <Button size="sm" disabled={p.labels.length === 0} onClick={() => edit(null)}>
              Pie options…
            </Button>
          </div>
          <AuxFigureFrame
            title={p.title}
            setTitle={p.setTitle}
            fmt={p.fmt}
            setFmt={p.setFmt}
            onExport={() => void p.exportNow()}
            notice={p.notice}
            problem={p.problem}
            preview={p.preview}
            alt="Pie chart preview"
            onPreviewDoubleClick={onPreviewDoubleClick}
          />
        </>
      )}
    </ToolWindow>
  );
}
