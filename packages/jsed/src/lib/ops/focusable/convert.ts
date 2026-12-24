/**
 * Change an element's tag while keeping its attributes and children.
 *
 * Preserves the child nodes by identity rather than re-parsing markup, so
 * anything holding a reference to a descendant (FOCUS, CURSOR) survives.
 */
import { checkDocumentNodes, isDocumentTagAllowed } from '@oneput/safe-html';
import * as domRules from '../../core/dom-rules.js';
import { JSED_IMPLICIT_CLASS } from '../../core/taxonomy.js';
import { removeFocus, removeSiblingFocus } from '../focus.js';
import { removeMarchingAnts } from '../marchingAnts.js';

/** Record of a tag change, replayable in either direction. */
export type ConvertElement = {
  action: 'convert-element';
  element: HTMLElement;
  newElement: HTMLElement;
};

/** Returns `null`, leaving the DOM alone, if the document policy refuses `el`'s attributes on the new tag. */
export function convertElement(el: HTMLElement, toTagName: string): ConvertElement | null {
  if (!isDocumentTagAllowed(toTagName)) throw new Error('Active document tag refused');
  const ownerDocument = Object.getOwnPropertyDescriptor(Node.prototype, 'ownerDocument')!.get!;
  const newElement = (ownerDocument.call(el) as Document).createElement(toTagName);
  copyAuthoredAttributes(el, newElement);
  if (!checkDocumentNodes(newElement)) return null;
  const op: ConvertElement = { action: 'convert-element', element: el, newElement };
  redoConvertElement(op);
  return op;
}

// An authored <form>'s named controls can shadow DOM members, so call them
// through their prototypes.
function copyAuthoredAttributes(from: HTMLElement, to: HTMLElement): void {
  const attributes = Object.getOwnPropertyDescriptor(Element.prototype, 'attributes')!.get!;
  for (const attribute of attributes.call(from) as NamedNodeMap) {
    Element.prototype.setAttributeNode.call(to, attribute.cloneNode() as Attr);
  }
  removeFocus(to);
  removeSiblingFocus(to);
  removeMarchingAnts(to);
  // A converted IMPLICIT_LINE is now authored; export would unwrap it otherwise.
  to.classList.remove(JSED_IMPLICIT_CLASS);
  if (to.classList.length === 0) to.removeAttribute('class');
}

/** Put the original element back, with the children it had. */
export function undoConvertElement({ element, newElement }: ConvertElement): void {
  Element.prototype.append.call(element, ...childNodesOf(newElement));
  Element.prototype.replaceWith.call(newElement, element);
}

/** Re-apply the tag change after {@link undoConvertElement}. */
export function redoConvertElement({ element, newElement }: ConvertElement): void {
  Element.prototype.before.call(element, newElement);
  Element.prototype.append.call(newElement, ...childNodesOf(element));
  Element.prototype.remove.call(element);
}

function childNodesOf(element: Element): ChildNode[] {
  const childNodes = Object.getOwnPropertyDescriptor(Node.prototype, 'childNodes')!.get!;
  return Array.from(childNodes.call(element) as NodeListOf<ChildNode>);
}

export function convert(el: HTMLElement, toTagName: string): HTMLElement | null {
  return convertElement(el, toTagName)?.newElement ?? null;
}

export function getConversionCandidates(el: HTMLElement | null, root: HTMLElement): string[] {
  if (!el) {
    return [];
  }
  if (!root.contains(el)) {
    return [];
  }
  return domRules.getConversionCandidates(el);
}
