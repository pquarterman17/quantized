// A legend's rows, split into columns when the legend look asks for them (`PlotView.legendLook.columns` / `oneRow`): `split` answers how
// many rows each column holds for `n` rows, as matplotlib splits them (`legendColumnSizes`), or null for one column. With one column the
// rows come back as they are (no wrapper), so an untouched legend keeps its markup.
import { Fragment, type ReactNode } from "react";

export default function LegendRows({ split, rows }: { split: (n: number) => number[] | null; rows: (ReactNode | null)[] }) {
  const shown = rows.filter((r) => r !== null && r !== undefined && r !== false);
  const sizes = split(shown.length);
  if (!sizes) return <>{shown}</>;
  let at = 0;
  return (
    <div className="qzk-legend-cols">
      {sizes.map((n, k) => {
        const col = shown.slice(at, at + n);
        at += n;
        return <div className="qzk-legend-col" key={k}><Fragment>{col}</Fragment></div>;
      })}
    </div>
  );
}
