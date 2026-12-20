// What an analysis warns about its result, in the warning colour, ALL of it (one line each). Put it where the result is read
// (above the table of numbers, never below it): a note under a long table is scrolled out of sight on a laptop screen.

export default function ResultWarnings({ warnings }: { warnings: readonly string[] }) {
  if (warnings.length === 0) return null;
  return (
    <div role="status" data-analysis-warnings="" className="qzk-ds-meta" style={{ margin: "8px 0", color: "var(--warn, #c90)", fontFamily: "var(--font-sans)" }}>
      {warnings.map((w) => <div key={w}>{w}</div>)}
    </div>
  );
}
