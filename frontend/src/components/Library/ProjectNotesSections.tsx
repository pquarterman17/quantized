// The Library's two project-text groups in ONE lazy chunk: Notes and the Results log (lib/projectNotes.ts). Each renders nothing
// when it has nothing to show; the Results log hides while a search is on.
import NotesSection from "./NotesSection";
import ResultsLogSection from "./ResultsLogSection";

export default function ProjectNotesSections({ query, searchActive }: { query?: string; searchActive: boolean }) {
  return (
    <>
      <NotesSection query={query} />
      {!searchActive && <ResultsLogSection />}
    </>
  );
}
