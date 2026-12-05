// The rows of a column's labels a statistics plot may name its boxes by: what the dataset on show offers, each with a name and
// whether any column has text in it. The rule itself is `Dist2Extra.labelRow` (read live by `components/Stage/statLiveText.ts`).

import { columnMetaList } from "./columnmeta";
import { labelRows } from "./labelRows";
import type { StatLabelRow } from "./statDist2Extra";
import type { DataStruct } from "./types";

export interface StatLabelChoice { value: StatLabelRow; label: string; filled: boolean }

const ROLE: Record<string, string> = { header: "Column name row", units: "Units row", comment: "Comments row", label: "Label row" };

/** The choices of `data`: Comments, Long name and Units always (a row without text is `filled: false`), then each label row of the file. */
export function statLabelChoices(data: DataStruct | null | undefined): StatLabelChoice[] {
  if (!data) return [];
  const metas = columnMetaList(data);
  const out: StatLabelChoice[] = [
    { value: "comments", label: "Comments", filled: metas.some((m) => !!m?.comment) },
    { value: "long_name", label: "Long name", filled: data.labels.some((l, i) => !!metas[i] && l !== metas[i]!.shortName) },
    { value: "units", label: "Units", filled: data.units.some((u) => !!u) },
  ];
  for (const r of labelRows(data)) {
    const sample = r.cells.find(Boolean);
    out.push({ value: `row:${r.index}`, label: `${ROLE[r.role] ?? "Label row"} ${r.index + 1}${sample ? ` (${sample}…)` : ""}`, filled: !!sample });
  }
  return out;
}
