/**
 * Dissolve an element into its parent while keeping its children, reversibly.
 *
 * Preserves child nodes by identity rather than re-parsing markup so references
 * to descendants (FOCUS, CURSOR) survive, and brackets the unwrapped range with
 * DELETE_MARKERs so undo restores the element around whatever remains between them.
 */
import { createElementDeleteMarker } from './retention.js';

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
