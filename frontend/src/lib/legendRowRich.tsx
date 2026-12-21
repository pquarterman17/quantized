// A legend row's text with spans (colour, size, font, underline of a part: `LegendLook.rich`), as DOM for the legend boxes. Used only
// while the source without its tags is exactly the row's text, so a renamed row (the inline editor, an older release) draws its plain
// text. Lazy: it rides the marks chunk beside `readLegendLook`. The export draws the same runs from the same source
// (`calc/figure_legend_rich.py`); `tests/fixtures/wire/legend_rich.json` pins the two together.

import type { ReactNode } from "react";

import type { LegendLook } from "./legendLookRead";
import { flatText, richFor, spanAst } from "./richSpans";
import { runCss } from "./richSpansEdit";
import type { RichNode } from "./richtext";

function nodes(list: RichNode[], key: string): ReactNode[] {
  return list.map((n, i) => {
    const k = `${key}.${i}`;
    if (n.kind === "text") return <span key={k} style={{ ...runCss(n.st), ...(n.bold ? { fontWeight: 700 } : {}), ...(n.italic ? { fontStyle: "italic" } : {}) }}>{n.text}</span>;
    if (n.kind === "sub" || n.kind === "sup") return n.kind === "sub" ? <sub key={k} style={{ fontSize: "0.7em" }}>{nodes(n.children, k)}</sub> : <sup key={k} style={{ fontSize: "0.7em" }}>{nodes(n.children, k)}</sup>;
    return <span key={k}>{flatText([n])}</span>; // a fraction, root or sum inside a span: its text, flat
  });
}

/** The row's spans as DOM, or null when this row has none (or its source is stale): the caller draws the plain text. */
export function legendRowRich(look: LegendLook | undefined, channel: number, text: string): ReactNode | null {
  const src = richFor(look?.rich?.[channel], text);
  const ast = src ? spanAst(src) : null;
  return ast ? <>{nodes(ast, "lr")}</> : null;
}
