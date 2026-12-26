// One chrome icon: a drawing from `lib/glyphPaths*`, sized by the control's font
// size (the type-scale tokens) and coloured by it. Decorative: the control that
// holds it carries the accessible name.

export default function Icon({ d, solid = false }: { d: string; solid?: boolean }) {
  return (
    <svg className="qzk-icon" viewBox="0 0 16 16" fill={solid ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      <path d={d} />
    </svg>
  );
}
