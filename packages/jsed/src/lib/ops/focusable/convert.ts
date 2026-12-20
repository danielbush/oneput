/**
 * Change an element's tag while keeping its children.
 *
 * Preserves the child nodes by identity rather than re-parsing markup, so
 * anything holding a reference to a descendant (FOCUS, CURSOR) survives.
 */
import { isDocumentTagAllowed } from '@oneput/safe-html';
import * as domRules from '../../core/dom-rules.js';

/** Record of a tag change, replayable in either direction. */
export type ConvertElement = {
  action: 'convert-element';
  element: HTMLElement;
  newElement: HTMLElement;
};

export function convertElement(el: HTMLElement, toTagName: string): ConvertElement {
  if (!isDocumentTagAllowed(toTagName)) throw new Error('Active document tag refused');
  const newElement = el.ownerDocument.createElement(toTagName);
  const op: ConvertElement = { action: 'convert-element', element: el, newElement };
  redoConvertElement(op);
  return op;
}

/** Put the original element back, with the children it had. */
export function undoConvertElement({ element, newElement }: ConvertElement): void {
  element.append(...Array.from(newElement.childNodes));
  newElement.replaceWith(element);
}

/** Re-apply the tag change after {@link undoConvertElement}. */
export function redoConvertElement({ element, newElement }: ConvertElement): void {
  element.before(newElement);
  newElement.append(...Array.from(element.childNodes));
  element.remove();
}

export function convert(el: HTMLElement, toTagName: string): HTMLElement {
  return convertElement(el, toTagName).newElement;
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
