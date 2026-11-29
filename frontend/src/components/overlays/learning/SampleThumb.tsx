// The little picture on a sample card (lib/learning/sampleThumbnail.ts draws it from the sample's own worksheet).
// Colours are the theme's, so it follows light and dark. It carries nothing a screen reader needs (the card's title and
// blurb say it), so it is hidden from them.

import { useMemo } from "react";

import { sampleThumbnail, THUMB_H, THUMB_W, type ThumbItem } from "../../../lib/learning/sampleThumbnail";
import type { Sample } from "../../../store/learningSamples";

const f = (n: number): number => Math.round(n * 100) / 100;
const path = (pts: readonly (readonly number[])[]): string => pts.map((p, i) => `${i ? "L" : "M"}${f(p[0]!)} ${f(p[1]!)}`).join("");

function Item({ item }: { item: ThumbItem }) {
  switch (item.t) {
    case "line": return <path d={path(item.pts)} fill="none" stroke="var(--accent)" strokeWidth={1} />;
    case "tri": return <path d={`${path(item.pts)}Z`} fill="none" stroke="var(--text-faint)" strokeWidth={0.8} />;
    case "dot": return <circle cx={f(item.x)} cy={f(item.y)} r={item.r} fill="var(--accent)" fillOpacity={f(0.2 + 0.8 * item.v)} />;
    case "bar": return <path d={`M${f(item.x)} ${f(item.y1)}V${f(item.y2)}`} stroke="var(--text-faint)" strokeWidth={0.7} />;
    case "cell": return <rect x={f(item.x)} y={f(item.y)} width={f(item.w + 0.2)} height={f(item.h + 0.2)} fill="var(--accent)" fillOpacity={f(0.08 + 0.92 * item.v)} />;
    case "box":
      return (
        <g stroke="var(--accent)" strokeWidth={0.8} fill="none">
          <path d={`M${f(item.x)} ${f(item.min)}V${f(item.q1)}M${f(item.x)} ${f(item.q3)}V${f(item.max)}`} />
          <rect x={f(item.x - item.w / 2)} y={f(item.q3)} width={f(item.w)} height={f(item.q1 - item.q3)} fill="var(--accent)" fillOpacity={0.2} />
          <path d={`M${f(item.x - item.w / 2)} ${f(item.med)}H${f(item.x + item.w / 2)}`} strokeWidth={1.4} />
        </g>
      );
  }
}

export default function SampleThumb({ sample }: { sample: Sample }) {
  const items = useMemo(() => sampleThumbnail(sample.family, sample.make().data), [sample]);
  return (
    <svg viewBox={`0 0 ${THUMB_W} ${THUMB_H}`} width="100%" height={72} aria-hidden="true" focusable="false" data-testid={`sample-thumb-${sample.id}`} preserveAspectRatio="xMidYMid meet">
      {items.map((it, i) => <Item key={i} item={it} />)}
    </svg>
  );
}
