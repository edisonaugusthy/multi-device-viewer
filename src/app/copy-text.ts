import { getViewerRoot } from "./viewer-context";

export async function copyText(text: string): Promise<void> {
  if (navigator.clipboard) {
    try { await navigator.clipboard.writeText(text); return; }
    catch (error) { if (!copyWithSelection(text)) throw error; return; }
  }
  if (!copyWithSelection(text)) throw new Error("The text could not be copied.");
}

function copyWithSelection(text: string): boolean {
  const root = getViewerRoot();
  const parent = root instanceof Document ? root.body : root;
  const active = (parent.getRootNode() as Document | ShadowRoot).activeElement;
  const field = document.createElement("textarea");
  field.value = text;
  field.readOnly = true;
  field.style.cssText = "position:fixed;top:0;left:0;opacity:0;pointer-events:none";
  parent.append(field);
  field.focus({ preventScroll: true });
  field.select();
  try { return document.execCommand("copy"); }
  finally {
    field.remove();
    if (active instanceof HTMLElement) active.focus({ preventScroll: true });
  }
}
