// The lazy half of components/overlays/ImportSurfacesGate.tsx.

import { useImportSurfaces } from "../../../store/importSurfaces";
import ImportProblemsCard from "./ImportProblemsCard";
import PastePreviewDialog from "./PastePreviewDialog";
import "./importSurfaces.css";

export default function ImportSurfaces() {
  const paste = useImportSurfaces((s) => s.paste);
  const failed = useImportSurfaces((s) => s.problems.length > 0);
  return (
    <>
      {failed && <ImportProblemsCard />}
      {paste && <PastePreviewDialog ask={paste} />}
    </>
  );
}
