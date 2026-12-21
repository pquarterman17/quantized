// The free/fixed toggle of a fit parameter. It names its STATE in words ("free" = the fit may move it,
// "fixed" = it stays), shows it by colour (pressed = free), and says what a click does in its tooltip.

export default function FitToggle({ label, vary, onToggle, className = "qzk-ws-fit" }: { label: string; vary: boolean; onToggle: () => void; className?: string }) {
  return (
    <button
      type="button"
      className={className}
      aria-pressed={vary}
      aria-label={`${label} ${vary ? "fitted" : "fixed"}`}
      data-tip={vary ? "Free: the fit moves it. Click to fix it." : "Fixed: the fit leaves it. Click to let the fit move it."}
      onClick={onToggle}
    >
      {vary ? "free" : "fixed"}
    </button>
  );
}
