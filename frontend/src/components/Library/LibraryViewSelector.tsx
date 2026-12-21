import type { LibraryViewMode } from "../../lib/libraryViewPrefs";

interface Props {
  mode: LibraryViewMode;
  onChange: (mode: LibraryViewMode) => void;
}

// One compact icon toggle; the words stay in the DOM for screen readers.
const OPTIONS: { mode: LibraryViewMode; name: string; glyph: string; title: string }[] = [
  { mode: "tree", name: "Tree", glyph: "☰", title: "Tree view — browse the folder and workbook hierarchy" },
  { mode: "tiles", name: "Tiles", glyph: "▦", title: "Tiles view — browse the Library in the main workspace" },
  { mode: "details", name: "Details", glyph: "☷", title: "Details view — compare and sort loaded items" },
];

export default function LibraryViewSelector({ mode, onChange }: Props) {
  return (
    <div className="qzk-lib-view-switch" role="group" aria-label="Library view">
      {OPTIONS.map((o) => (
        <button
          key={o.mode}
          type="button"
          className="qzk-lib-view-option"
          aria-pressed={mode === o.mode}
          title={o.title}
          onClick={() => onChange(o.mode)}
        >
          <span aria-hidden="true">{o.glyph}</span>
          <span className="qz-sr-only">{o.name}</span>
        </button>
      ))}
    </div>
  );
}
