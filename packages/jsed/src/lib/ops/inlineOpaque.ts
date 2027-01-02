/**
 * Remove an INLINE_OPAQUE or void element from a LINE, reversibly, as
 * `token.remove` does for a TOKEN.
 */
import { isLastText } from '../core/lineSegment.js';
import { createAnchor } from './anchor.js';
import {
  createElementDeleteMarker,
  restoreRetainedElement,
  retainElementPosition
} from './focusable/retention.js';
import {
  deleteElement,
  redoDeleteElement,
  undoDeleteElement,
  type DeleteElement
} from './focusable/remove.js';
import {
  redoRemoveSeparatorsAround,
  removeSeparatorsAround,
  undoRemoveSeparatorsAround,
  type RemoveSeparatorsAround
} from './space.js';

export type RemoveInlineOpaque = RemoveSeparatorsAround & {
  action: 'remove-inline-opaque';
  deleted: DeleteElement;
  /** Takes the seat when the LINE_SEGMENT is left without text. */
  anchor?: HTMLElement;
  /** Holds the ANCHOR's seat while undone (present iff `anchor` is). */
  anchorMarker?: HTMLElement;
};

/** If `anchorize` and no text is left beside `el`, leave an ANCHOR and the SEPARATORs. */
export function removeInlineOpaque(el: HTMLElement, anchorize = true): RemoveInlineOpaque {
  let anchor: HTMLElement | undefined;
  let anchorMarker: HTMLElement | undefined;
  if (anchorize && isLastText(el)) {
    anchor = createAnchor();
    anchorMarker = createElementDeleteMarker(el.ownerDocument);
    el.before(anchor);
  }
  const deleted = deleteElement(el);
  const separators = anchor
    ? { nextSeparator: false as const, previousSeparator: false as const }
    : removeSeparatorsAround(deleted.marker);
  return { action: 'remove-inline-opaque', deleted, anchor, anchorMarker, ...separators };
}

export function undoRemoveInlineOpaque(op: RemoveInlineOpaque) {
  if (op.anchor && op.anchorMarker) {
    retainElementPosition(op.anchor, op.anchorMarker);
  }
  undoRemoveSeparatorsAround(op);
  undoDeleteElement(op.deleted);
}

export function redoRemoveInlineOpaque(op: RemoveInlineOpaque) {
  if (op.anchor && op.anchorMarker) {
    restoreRetainedElement(op.anchor, op.anchorMarker);
  }
  redoDeleteElement(op.deleted);
  redoRemoveSeparatorsAround(op);
}
