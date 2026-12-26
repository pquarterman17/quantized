// One chrome icon: a drawing from `lib/glyphPaths*`, sized by the control's font
// size (the type-scale tokens) and coloured by it; the stroke is set by `.qzk-icon`
// in shell.css. Decorative unless `label` is
// given: then the mark is a word of the control's name ("Add" before "condition").

export default function Icon({ d, solid = false, label }: { d: string; solid?: boolean; label?: string }) {
  return (
    <svg className="qzk-icon" viewBox="0 0 16 16" fill={solid ? "currentColor" : "none"} role={label && "img"} aria-label={label} aria-hidden={label ? undefined : true} focusable="false">
      <path d={d} />
    </svg>
  );
}
