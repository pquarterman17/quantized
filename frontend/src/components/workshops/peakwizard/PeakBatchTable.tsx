// Peak analyzer batch — the sortable uncertainty / diagnostic table (audit
// P2.4 slice 4). Rows come from ./peakBatchRows (pure): one per (dataset,
// peak), a failed dataset as one row with its reason. Every missing error is
// "± —" whose tooltip says WHY (./modelFitReasons); the objective column
// names what each fit minimised (SSR, or χ² only for a weighted fit); the
// warnings cell shows the count, the texts on hover and on expand. The sort
// is the VIEW's state (PeakBatchView), so the CSV it exports is in exactly
// the order shown here.

import { Fragment, type ReactNode } from "react";

import { fmtNum } from "../../../lib/format";
import { valueErrCells } from "../../../lib/valueErrCells";
import { DERIVED, type BatchSort, type BatchTableRow, type SortKey, type ValueErr } from "./peakBatchRows";
import { Button } from "../../primitives/ButtonSelect";
import Icon from "../../../lib/Icon";
import { ARROW_DOWN, ARROW_UP } from "../../../lib/glyphPaths";

const faint = { color: "var(--text-faint)" } as const;
const mono = { fontFamily: "var(--font-ui)", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" } as const;

const COLUMNS: { key: SortKey | null; label: string }[] = [
  { key: "dataset", label: "Dataset" },
  { key: "peak", label: "#" },
  { key: "shape", label: "Shape" },
  { key: "status", label: "Status" },
  { key: "center", label: "Center" },
  { key: "fwhm", label: "FWHM" },
  { key: "height", label: "Height" },
  { key: "area", label: "Area" },
  { key: "rSquared", label: "R²" },
  { key: "objective", label: "Objective" },
  { key: "reducedObjective", label: "Reduced" },
  { key: "aic", label: "AIC" },
  { key: "bic", label: "BIC" },
  { key: "nPoints", label: "Points" },
  { key: "warnings", label: "Warnings" },
  { key: null, label: "Flags" },
];

function Pm({ c }: { c: ValueErr | null }): ReactNode {
  if (!c) return <span style={faint}>—</span>;
  // Curve Fit's value ± error rounding, as every peak table (lib/valueErrCells).
  const cells = valueErrCells(c.value, c.err);
  if (cells.inline !== null) return <span style={mono}>{cells.inline}</span>;
  return (
    <span style={mono}>
      {cells.value}{" "}
      {cells.error !== null ? (
        <span style={faint}>± {cells.error}</span>
      ) : (
        <span style={faint} title={c.reason ?? "no error reported"} data-no-error="">
          ± —
        </span>
      )}
    </span>
  );
}

function Objective({ label, value }: { label: string | null; value: number | null }): ReactNode {
  if (label === null) return <span style={faint}>—</span>;
  return (
    <span style={mono} data-objective={label}>
      <span style={faint}>{label}</span> {fmtNum(value)}
    </span>
  );
}

function Warnings({ list }: { list: string[] }): ReactNode {
  if (list.length === 0) return <span style={mono}>0</span>;
  return (
    <details>
      <summary title={list.join("\n")} style={{ ...mono, color: "var(--warn)" }}>
        {list.length}
      </summary>
      <ul role="list" style={{ margin: 0, paddingLeft: 14, fontSize: "var(--font-size-sm)", minWidth: 220 }}>
        {list.map((w, i) => (
          <li key={i}>{w}</li>
        ))}
      </ul>
    </details>
  );
}

function Flags({ r }: { r: BatchTableRow }): ReactNode {
  const parts = [
    r.atBound.length ? `at bound: ${r.atBound.join(", ")}` : null,
    r.undetermined.length ? `undetermined: ${r.undetermined.join(", ")}` : null,
  ].filter((p): p is string => p !== null);
  return parts.length ? <span style={{ color: "var(--warn)" }}>{parts.join("; ")}</span> : <span style={faint}>—</span>;
}

function Status({ r }: { r: BatchTableRow }): ReactNode {
  const tone = r.status === "converged" ? "var(--ok)" : r.error ? "var(--danger)" : "var(--warn)";
  return (
    <span>
      <span style={{ color: tone, whiteSpace: "nowrap" }}>{r.status}</span>
    </span>
  );
}

/** `rows` are shown as given (already sorted by `sort`); a header click asks
 *  the owner to sort by that column (again: the other direction). */
export default function PeakBatchTable({ rows, sort, onSort }: {
  rows: BatchTableRow[];
  sort: BatchSort | null;
  onSort: (key: SortKey) => void;
}) {

  return (
    <div style={{ overflow: "auto", maxHeight: 320, marginTop: 6 }}>
      <table className="qz-table" aria-label="batch results">
        <thead>
          <tr>
            {COLUMNS.map((c) => (
              <th
                key={c.label}
                aria-sort={sort && c.key === sort.key ? (sort.dir === "asc" ? "ascending" : "descending") : undefined}
              >
                {c.key ? (
                  <Button type="button" variant="ghost" size="sm" onClick={() => onSort(c.key!)}>
                    {c.label}
                    {sort?.key === c.key ? (sort.dir === "asc" ? <span> <Icon d={ARROW_UP} /></span> : <span> <Icon d={ARROW_DOWN} /></span>) : ""}
                  </Button>
                ) : (
                  c.label
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <Fragment key={`${r.datasetId}:${r.peak ?? "x"}`}>
            <tr data-status={r.status}>
              <td>{r.dataset}</td>
              <td style={mono}>{r.peak ?? "—"}</td>
              <td>{r.shape ?? "—"}</td>
              <td><Status r={r} /></td>
              {DERIVED.map((k) => (
                <td key={k}><Pm c={r[k]} /></td>
              ))}
              <td style={mono}>{fmtNum(r.rSquared)}</td>
              <td><Objective label={r.objectiveLabel} value={r.objective} /></td>
              <td>
                <Objective label={r.objectiveLabel && `red. ${r.objectiveLabel}`} value={r.reducedObjective} />
              </td>
              <td style={mono}>{fmtNum(r.aic)}</td>
              <td style={mono}>{fmtNum(r.bic)}</td>
              <td style={mono}>{r.nPoints ?? "—"}</td>
              <td><Warnings list={r.warnings} /></td>
              <td><Flags r={r} /></td>
            </tr>
            {/* The reason has the table's full width under its row, not a narrow cell. */}
            {r.error && (
              <tr data-why="">
                <td colSpan={COLUMNS.length} style={{ ...faint, whiteSpace: "normal", wordBreak: "break-word", userSelect: "text" }}>{r.dataset}: {r.error}</td>
              </tr>
            )}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}
