// The dashed line a cut drag draws over the map canvas (host pixels).

export default function MapDragLine({ a, b }: { a: [number, number]; b: [number, number] }) {
  return (
    <svg style={{ position: "absolute", inset: 0, pointerEvents: "none" }} width="100%" height="100%">
      <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke="var(--accent)" strokeWidth={1.5} strokeDasharray="5 4" />
    </svg>
  );
}
