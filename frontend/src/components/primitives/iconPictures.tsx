// The small pictures of the icon dropdowns (`IconSelect`): a symbol shape, a line dash, a fill pattern, an arrowhead. A symbol
// is drawn from the outlines the canvas and the export use (`lib/markers.markerSubpaths`, `lib/symbolGeometry`), a dash from
// the lengths the canvas draws (`lib/dashList`); nothing here is a second drawing of those.

import type { ReactNode } from "react";

import { dashSvg } from "../../lib/dashList";
import { DASH_NAMES, type DashKind } from "../../lib/dashListUi";
import { DRAWN_PATTERNS } from "../../lib/fillPattern";
import { markerSubpaths } from "../../lib/markers";
import { KIND_OUTLINE, isOpenKind, validKind } from "../../lib/symbolGeometry";
import type { MarkerShape } from "../../lib/types";
import type { IconOption } from "./IconSelect";

const R = 7;
const C = 10;
const pts = (sub: [number, number][]) => sub.map(([x, y]) => `${x},${y}`).join(" ");
const common = { stroke: "currentColor", strokeWidth: 1.4, strokeLinejoin: "round" as const };

/** The picture of one symbol shape (an older glyph's name or a kind's), 40 x 20 with the symbol centred. */
export function SymbolPicture({ value }: { value: string }) {
  let body: ReactNode;
  if (validKind(value)) {
    const sub = KIND_OUTLINE[value].map(([x, y]): [number, number] => [C + x * R, C + y * R]);
    body = isOpenKind(value) ? <polyline points={pts(sub)} fill="none" {...common} /> : <polygon points={pts(sub)} fill="currentColor" {...common} />;
  } else if (value === "circle") {
    body = <circle cx={C} cy={C} r={R} fill="currentColor" {...common} />;
  } else {
    const shape = value as MarkerShape;
    const subs = markerSubpaths(shape, C, C, R);
    const closed = shape === "square" || shape === "triangle" || shape === "downtriangle" || shape === "diamond";
    body = subs.map((s, i) => (closed ? <polygon key={i} points={pts(s)} fill="currentColor" {...common} /> : <polyline key={i} points={pts(s)} fill="none" {...common} />));
  }
  return <svg viewBox="0 0 20 20" width={20} height={20}>{body}</svg>;
}

/** A line of the dash `kind` (custom: `custom`, default 6 3), as the canvas lays it out. */
export function DashPicture({ kind, custom }: { kind: string; custom?: unknown }) {
  const list = kind === "custom" && !Array.isArray(custom) ? [6, 3] : custom;
  const dash = dashSvg(kind, list, 1, 1.5);
  return <svg viewBox="0 0 40 20" width={40} height={20}><line x1={1} x2={39} y1={10} y2={10} stroke="currentColor" strokeWidth={1.5} strokeDasharray={dash} /></svg>;
}

/** A square of the fill pattern. */
export function PatternPicture({ pattern }: { pattern: string }) {
  const g = 5;
  const lines: ReactNode[] = [];
  const diag = (back: boolean) => {
    for (let c = -20; c <= 40; c += g) lines.push(<line key={`${back}${c}`} x1={back ? c + 16 : c} y1={2} x2={back ? c : c + 16} y2={18} />);
  };
  if (pattern === "forward" || pattern === "cross") diag(false);
  if (pattern === "backward" || pattern === "cross") diag(true);
  if (pattern === "horizontal" || pattern === "grid") for (let y = 4; y < 18; y += g) lines.push(<line key={`h${y}`} x1={2} x2={38} y1={y} y2={y} />);
  if (pattern === "vertical" || pattern === "grid") for (let x = 4; x < 38; x += g) lines.push(<line key={`v${x}`} x1={x} x2={x} y1={2} y2={18} />);
  const dots = pattern === "dots" ? [4, 9, 14].flatMap((y, j) => Array.from({ length: 7 }, (_, i) => <circle key={`${j}${i}`} cx={4 + i * 5 + (j % 2) * 2.5} cy={y + 1} r={0.9} fill="currentColor" stroke="none" />)) : null;
  return (
    <svg viewBox="0 0 40 20" width={40} height={20}>
      <defs><clipPath id={`pp-${pattern}`}><rect x={2} y={2} width={36} height={16} /></clipPath></defs>
      <rect x={2} y={2} width={36} height={16} fill="none" stroke="currentColor" strokeWidth={0.8} opacity={0.6} />
      <g clipPath={`url(#pp-${pattern})`} stroke="currentColor" strokeWidth={1}>{lines}{dots}</g>
    </svg>
  );
}

/** An arrow whose head is `head`: "arrow" (or "tri"), "bar", "sq", "ci", "di". */
export function HeadPicture({ head }: { head: string }) {
  const x = 30;
  let h: ReactNode;
  if (head === "bar") h = <line x1={x + 4} x2={x + 4} y1={4} y2={16} stroke="currentColor" strokeWidth={1.6} />;
  else if (head === "sq") h = <rect x={x} y={6} width={8} height={8} fill="currentColor" />;
  else if (head === "ci") h = <circle cx={x + 4} cy={10} r={4.5} fill="currentColor" />;
  else if (head === "di") h = <polygon points={`${x - 1},10 ${x + 4},4.5 ${x + 9},10 ${x + 4},15.5`} fill="currentColor" />;
  else h = <polygon points={`${x - 2},4 ${x + 9},10 ${x - 2},16`} fill="currentColor" />;
  return <svg viewBox="0 0 40 20" width={40} height={20}><line x1={2} x2={x} y1={10} y2={10} stroke="currentColor" strokeWidth={1.5} />{h}</svg>;
}

/** The grid's two short names are the dash list's "dashed" and "dotted" for the picture. */
const DASH_ALIAS: Record<string, string> = { dash: "dashed", dot: "dotted" };

export const dashOptions = (kinds: readonly string[], names: Record<string, string> = DASH_NAMES, custom?: unknown): IconOption[] =>
  kinds.map((k) => ({ value: k, label: names[k] ?? k, icon: <DashPicture kind={DASH_ALIAS[k] ?? k} custom={custom} /> }));

/** A symbol label as the dropdown shows it: the glyph prefix of the older list dropped, the first letter capitalised ("Triangle (down)"). */
export const symbolLabel = (label: string): string => {
  const s = label.replace(/^[^\p{L}\p{N}]+ /u, "");
  return s.charAt(0).toUpperCase() + s.slice(1);
};

export const patternOptions = (): IconOption[] =>
  [{ value: "none", label: "None", icon: <PatternPicture pattern="none" /> }, ...DRAWN_PATTERNS.map((p) => ({ value: p, label: p[0]!.toUpperCase() + p.slice(1), icon: <PatternPicture pattern={p} /> }))];

export const headOptions = (list: readonly { value: string; label: string }[]): IconOption[] => list.map((o) => ({ ...o, icon: <HeadPicture head={o.value} /> }));

export const symbolOptions = (list: readonly { value: string; label: string }[]): IconOption[] =>
  list.map((o) => ({ value: o.value, label: symbolLabel(o.label), icon: o.value === "" ? null : <SymbolPicture value={o.value} /> }));

export type { DashKind };
