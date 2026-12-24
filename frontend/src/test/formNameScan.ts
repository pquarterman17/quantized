// Source scanner for form controls with no accessible name (WCAG 1.3.1 / 4.1.2):
// a visible <label> beside a control names nothing unless it wraps it or points
// at it. Used by ../accessibleNames.test.ts.
import ts from "typescript";

const CONTROLS = new Set(["select", "input", "textarea", "Select", "NumberField", "BufferedNumberField", "SizeCombo", "IconSelect", "ButtonSelect", "NumField", "ColumnSelect"]);
/** Attributes that name the control, or may (a spread, a `label` prop, an `id` a label can point at). */
const NAMING = new Set(["aria-label", "aria-labelledby", "title", "id", "label", "ariaLabel"]);
const UNNAMED_TYPES = /hidden|file|submit|button/;

export function findUnnamedFields(source: string): { line: number; tag: string }[] {
  const sf = ts.createSourceFile("x.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const hits: { line: number; tag: string }[] = [];
  const visit = (n: ts.Node): void => {
    if (ts.isJsxSelfClosingElement(n) || ts.isJsxOpeningElement(n)) {
      const tag = n.tagName.getText(sf);
      if (CONTROLS.has(tag) && !isNamed(n, sf)) hits.push({ line: sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1, tag });
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return hits;
}

function isNamed(n: ts.JsxSelfClosingElement | ts.JsxOpeningElement, sf: ts.SourceFile): boolean {
  for (const a of n.attributes.properties) {
    if (ts.isJsxSpreadAttribute(a)) return true;
    const name = a.name.getText(sf);
    if (NAMING.has(name)) return true;
    if (name === "type" && UNNAMED_TYPES.test(a.initializer?.getText(sf) ?? "")) return true;
  }
  // A wrapping <label>, or a wrapper component that renders one (…Label, …Field).
  for (let p: ts.Node | undefined = n.parent; p; p = p.parent) {
    if (ts.isJsxElement(p) && /^label$|^Picker$|Label$|Field$|FieldRow$/.test(p.openingElement.tagName.getText(sf))) return true;
  }
  return false;
}
