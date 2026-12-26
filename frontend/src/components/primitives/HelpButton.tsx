import { helpBeside } from "../../lib/helpBeside";

/** The `?` that opens Help already filtered to `topic`: the same button the
 *  card and tool-window title bars carry, for a page that has neither. */
export default function HelpButton({ topic, label }: { topic: string; label: string }) {
  return (
    <button
      type="button"
      className="qz-card-help"
      aria-label={`Help for ${label}`}
      data-tip="Open related help"
      data-tip-desc="What this page does, beside it."
      onClick={(e) => helpBeside(e.currentTarget, topic)}
    >
      {/* Decorative: the accessible name comes from aria-label above. */}
      <span aria-hidden="true">?</span>
    </button>
  );
}
