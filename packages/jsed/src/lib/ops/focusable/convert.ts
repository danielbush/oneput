import { isDocumentTagAllowed } from '@oneput/safe-html';
/**
 * Change an element's tag while keeping its children, or dissolve it entirely.
 *
 * Both preserve the child nodes by identity rather than re-parsing markup, so
 * anything holding a reference to a descendant (FOCUS, CURSOR) survives.
 */
import { createElementDeleteMarker } from './retention.js';
import * as domRules from '../../core/dom-rules.js';

/** Record of dissolving an element into its parent, replayable in either direction. */
export type UnwrapElement = {
  action: 'unwrap-element';
  element: HTMLElement;
  /** Bracket the unwrapped range, so later edits to the children cannot lose it. */
  start: HTMLElement;
  end: HTMLElement;
};

export function unwrapElement(el: HTMLElement): UnwrapElement {
  const op: UnwrapElement = {
    action: 'unwrap-element',
    element: el,
    start: createElementDeleteMarker(el.ownerDocument),
    end: createElementDeleteMarker(el.ownerDocument)
  };
  redoUnwrapElement(op);
  return op;
}

/** Put the original element back around whatever now sits between the markers. */
export function undoUnwrapElement({ element, start, end }: UnwrapElement): void {
  start.replaceWith(element);
  while (element.nextSibling !== end) element.appendChild(element.nextSibling!);
  end.remove();
}

/** Re-apply the unwrap after {@link undoUnwrapElement}. */
export function redoUnwrapElement({ element, start, end }: UnwrapElement): void {
  element.before(start, end);
  while (element.firstChild) end.before(element.firstChild);
  element.remove();
}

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
