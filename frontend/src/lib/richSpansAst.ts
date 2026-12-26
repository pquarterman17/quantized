// The half of lib/richSpans.ts that draws: a span source as a label AST. Only the
// title plugin, the legend and the Axis popup call it, so richSpans.ts re-exports
// it and no eager module imports a name of it (bundle diet).

import { richLabelAst, type RichNode, type RunStyle } from "./richtext";
import { parseSpans } from "./richSpans";

const styled = (nodes: RichNode[], st: RunStyle): RichNode[] =>
  nodes.map((n) => {
    if (n.kind === "text") return { ...n, st };
    if (n.kind === "sub" || n.kind === "sup") return { ...n, children: styled(n.children, st) };
    if (n.kind === "frac") return { ...n, num: styled(n.num, st), den: styled(n.den, st) };
    if (n.kind === "sqrt") return { ...n, radicand: styled(n.radicand, st), index: n.index && styled(n.index, st) };
    return n;
  });

/** The AST of a span source: each run parsed by the shared label parser (a run with invalid math stays literal), then given its
 *  style. Null when `src` has no valid spans. */
export function spanAst(src: string): RichNode[] | null {
  const runs = parseSpans(src);
  if (!runs) return null;
  const hasSt = (st: RunStyle): boolean => Object.keys(st).length > 0;
  return runs.flatMap((r) => {
    const nodes = richLabelAst(r.text) ?? [{ kind: "text" as const, text: r.text, italic: false }];
    return hasSt(r.st) ? styled(nodes, r.st) : nodes;
  });
}

/** The text a node list shows, flattened: two sources of one text have the same flat text. */
export const flatText = (nodes: RichNode[]): string =>
  nodes.map((n) => (n.kind === "text" ? n.text : n.kind === "sub" || n.kind === "sup" ? flatText(n.children) : n.kind === "frac" ? flatText(n.num) + flatText(n.den) : n.kind === "sqrt" ? flatText(n.radicand) : n.op)).join("");

export const LINES = /\r?\n/;
