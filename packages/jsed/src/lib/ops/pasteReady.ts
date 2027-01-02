import { JSED_PASTE_READY_CLASS } from '../core/taxonomy.js';

const getClassList = Object.getOwnPropertyDescriptor(Element.prototype, 'classList')!.get!;

/** Mark the document root paste-ready. */
export function addPasteReady(root: HTMLElement): void {
  // Prototype access prevents named <form> controls from shadowing DOM members.
  const classList = getClassList.call(root) as DOMTokenList;
  classList.add(JSED_PASTE_READY_CLASS);
}

/** Remove the paste-ready cue from the document root. */
export function removePasteReady(root: HTMLElement): void {
  // Prototype access prevents named <form> controls from shadowing DOM members.
  const classList = getClassList.call(root) as DOMTokenList;
  if (!classList.contains(JSED_PASTE_READY_CLASS)) {
    return;
  }
  classList.remove(JSED_PASTE_READY_CLASS);
  if (classList.length === 0) {
    Element.prototype.removeAttribute.call(root, 'class');
  }
}
