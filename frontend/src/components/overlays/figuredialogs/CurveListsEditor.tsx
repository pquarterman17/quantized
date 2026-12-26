// The lists a graph's curves take in turn (wave 53, Origin's Line > Group): colours, dashes and symbols. Each list is rows that can
// be edited, moved and removed; an empty list leaves that property to the built-in cycle. Pure view over a draft `SeriesRamp`;
// the dialog (ColorGradientDialog) owns the draft, the apply and the undo step.

import { LIST_DASHES } from "../../../lib/seriesRampImpl";
import type { SeriesRamp } from "../../../lib/seriesRamp";
import { Select } from "../../primitives";
import { SHAPE_OPTIONS } from "./curve/SymbolShapePicker";
import { Button } from "../../primitives/ButtonSelect";
import Icon from "../../primitives/Icon";
import { ARROW_DOWN, ARROW_UP, MINUS } from "../../../lib/glyphPaths";

type Key = "colors" | "dashes" | "symbols";
const DASH_OPTS = LIST_DASHES.map((d) => ({ value: d, label: d.replace(/^short/, "short ").replace("dashdotdot", "dash dot dot").replace("dashdot", "dash dot") }));
const NEW: Record<Key, (list: string[]) => string> = {
  colors: (l) => l[l.length - 1] ?? "#1f77b4",
  dashes: (l) => LIST_DASHES[l.length % LIST_DASHES.length],
  symbols: (l) => SHAPE_OPTIONS[l.length % SHAPE_OPTIONS.length].value,
};

interface Props {
  draft: SeriesRamp;
  onChange: (patch: Partial<SeriesRamp>) => void;
  /** Shown for a list with no rows. */
  empty: Record<Key, string>;
  /** Colours are a gradient: the colour list is not offered. */
  gradient: boolean;
}

function Rows({ k, title, list, set, hint }: { k: Key; title: string; list: string[]; set: (l: string[] | undefined) => void; hint: string }) {
  const edit = (i: number, v: string) => set(list.map((x, j) => (j === i ? v : x)));
  const move = (i: number, d: number) => {
    const next = [...list];
    [next[i], next[i + d]] = [next[i + d], next[i]];
    set(next);
  };
  return (
    <div role="group" aria-label={title} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span className="qzk-field-lbl" style={{ margin: 0 }}>{title}</span>
        <Button type="button" aria-label={`Add to ${title.toLowerCase()}`} disabled={list.length >= 24} onClick={() => set([...list, NEW[k](list)])}>Add</Button>
        <Button type="button" variant="ghost" aria-label={`Reset ${title.toLowerCase()}`} disabled={list.length === 0} onClick={() => set(undefined)}>Reset</Button>
      </div>
      {list.length === 0 && <div className="qzk-helptext">{hint}</div>}
      <ol style={{ listStyle: "none", margin: 0, padding: 0, maxHeight: 130, overflowY: "auto", display: "flex", flexDirection: "column", gap: 3 }}>
        {list.map((v, i) => (
          <li key={i} style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span className="qzk-ds-meta" style={{ width: 18 }}>{i + 1}</span>
            {k === "colors" && <input type="color" aria-label={`${title} ${i + 1}`} value={v} onChange={(e) => edit(i, e.target.value)} />}
            {k === "dashes" && <Select options={DASH_OPTS} aria-label={`${title} ${i + 1}`} value={v} onChange={(e) => edit(i, e.target.value)} />}
            {k === "symbols" && <Select options={SHAPE_OPTIONS} aria-label={`${title} ${i + 1}`} value={v} onChange={(e) => edit(i, e.target.value)} />}
            <Button type="button" variant="ghost" aria-label={`Move ${title.toLowerCase()} ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)}><Icon d={ARROW_UP} /></Button>
            <Button type="button" variant="ghost" aria-label={`Move ${title.toLowerCase()} ${i + 1} down`} disabled={i === list.length - 1} onClick={() => move(i, 1)}><Icon d={ARROW_DOWN} /></Button>
            <Button type="button" variant="ghost" aria-label={`Remove ${title.toLowerCase()} ${i + 1}`} onClick={() => set(list.filter((_, j) => j !== i))}><Icon d={MINUS} /></Button>
          </li>
        ))}
      </ol>
    </div>
  );
}

export default function CurveListsEditor({ draft, onChange, empty, gradient }: Props) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      {gradient ? (
        <div className="qzk-helptext" role="note">The curves are coloured by the gradient above; choose "List" for the colours to give your own.</div>
      ) : (
        <Rows k="colors" title="Colours" list={draft.colors ?? []} set={(colors) => onChange({ colors })} hint={empty.colors} />
      )}
      <Rows k="dashes" title="Dashes" list={draft.dashes ?? []} set={(dashes) => onChange({ dashes })} hint={empty.dashes} />
      <Rows k="symbols" title="Symbols" list={draft.symbols ?? []} set={(symbols) => onChange({ symbols })} hint={empty.symbols} />
    </div>
  );
}
