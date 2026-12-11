import { getNextSibling, getPreviousSibling } from '../core/sibling.js';
import { canCreateWithAnchor } from '../core/dom-rules.js';
import {
  isAnchor,
  isFocusCandidate,
  isFocusable,
  isIgnorable,
  isImplicitLine,
  isInline,
  isOpaque,
  isLine,
  isLineSibling,
  isToken,
  isTokenizableTextNode,
  isWhitespaceTextNode,
  JSED_ANCHOR_CLASS
} from '../core/taxonomy.js';
import { findNextNode } from '../core/walk2.js';
import type { NormalizationChanges } from './NormalizationChanges.js';

/**
 * Create an ANCHOR
 *
 * This is a token that contains text that represents a text anchor.  We add an
 * additional class to help detect it.
 */
export function createAnchor(): HTMLElement {
  const el = document.createElement('span');
  el.classList.add(JSED_ANCHOR_CLASS);
  return el;
}

function hasNonIgnorableLineContent(node: Node): boolean {
  if (node instanceof Text) {
    return (node.textContent ?? '').trim() !== '';
  }

  if (!(node instanceof Element)) {
    return false;
  }

  if (isIgnorable(node)) {
    return false;
  }

  if (isToken(node)) {
    return true;
  }

  for (const child of Array.from(node.childNodes)) {
    if (hasNonIgnorableLineContent(child)) {
      return true;
    }
  }

  return false;
}

/**
 * Return true when a LINE is effectively empty for anchor insertion.
 *
 * IGNORABLE subtrees are treated as absent so element indicators and similar
 * UI aids do not block inserting an ANCHOR into an otherwise empty LINE.
 */
export function canInsertAnchorInLine(line: HTMLElement): boolean {
  if (!isLine(line)) {
    return false;
  }

  return !hasNonIgnorableLineContent(line);
}

/**
 * Get the immediate editable boundary after a focused tag where an ANCHOR can
 * be inserted.
 *
 * IGNORABLE siblings are skipped. A whitespace text node remains a valid
 * insertion boundary: inserting "after tag" places the ANCHOR before that
 * space node so the user can type text on the tag-side of the space.
 *
 * Returns null when the boundary is already represented by a non-whitespace
 * text node, a TOKEN, or an IMPLICIT_LINE.
 */
export function getAnchorAfterTagInsertionPoint(
  focus: HTMLElement
): { parent: Node; next: Node | null } | null {
  if (isToken(focus) || isLine(focus) || !focus.parentNode) {
    return null;
  }

  const next = getNextSibling(focus, (node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      return true;
    }
    return !(node instanceof Element && isIgnorable(node));
  });

  if (next?.nodeType === Node.TEXT_NODE) {
    return isWhitespaceTextNode(next) ? { parent: focus.parentNode, next } : null;
  }

  if (next && !(next instanceof HTMLElement)) {
    return null;
  }

  if (next && (isToken(next) || isImplicitLine(next))) {
    return null;
  }

  return { parent: focus.parentNode, next };
}

/**
 * Insert an ANCHOR at the immediate boundary after `focus`.
 *
 * Returns the inserted ANCHOR, or null if that boundary is already represented
 * and no anchor should be created.
 */
export function insertAnchorAfterTag(focus: HTMLElement): HTMLElement | null {
  const insertionPoint = getAnchorAfterTagInsertionPoint(focus);
  if (!insertionPoint) {
    return null;
  }

  const anchor = createAnchor();
  insertionPoint.parent.insertBefore(anchor, insertionPoint.next);
  return anchor;
}

export function getRemovableAnchorAfterTag(focus: HTMLElement): HTMLElement | null {
  if (isToken(focus) || isLine(focus) || !focus.parentNode) {
    return null;
  }

  const next = getNextSibling(focus, (node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      return true;
    }
    return !(node instanceof Element && isIgnorable(node));
  });

  if (next instanceof HTMLElement && isAnchor(next)) {
    return next;
  }

  if (next instanceof Text && isWhitespaceTextNode(next)) {
    const nextAfterWhitespace = getNextSibling(next, (node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        return true;
      }
      return !(node instanceof Element && isIgnorable(node));
    });
    return nextAfterWhitespace instanceof HTMLElement && isAnchor(nextAfterWhitespace)
      ? nextAfterWhitespace
      : null;
  }

  return null;
}

export function removeAnchorAfterTag(focus: HTMLElement): HTMLElement | null {
  const anchor = getRemovableAnchorAfterTag(focus);
  if (!anchor) {
    return null;
  }
  anchor.remove();
  return anchor;
}

/**
 * Get the immediate editable boundary before a focused tag where an ANCHOR can
 * be inserted.
 *
 * IGNORABLE siblings are skipped. A whitespace text node remains a valid
 * insertion boundary: inserting "before tag" places the ANCHOR after that
 * space node and immediately before the focused tag.
 *
 * Returns null when the boundary is already represented by a non-whitespace
 * text node, a TOKEN, or an IMPLICIT_LINE.
 */
export function getAnchorBeforeTagInsertionPoint(
  focus: HTMLElement
): { parent: Node; previous: Node | null } | null {
  if (isToken(focus) || isLine(focus) || !focus.parentNode) {
    return null;
  }

  const previous = getPreviousSibling(focus, (node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      return true;
    }
    return !(node instanceof Element && isIgnorable(node));
  });

  if (previous?.nodeType === Node.TEXT_NODE) {
    return isWhitespaceTextNode(previous) ? { parent: focus.parentNode, previous } : null;
  }

  if (previous && !(previous instanceof HTMLElement)) {
    return null;
  }

  if (previous && (isToken(previous) || isImplicitLine(previous))) {
    return null;
  }

  return { parent: focus.parentNode, previous };
}

/**
 * Insert an ANCHOR at the immediate boundary before `focus`.
 *
 * Returns the inserted ANCHOR, or null if that boundary is already represented
 * and no anchor should be created.
 */
export function insertAnchorBeforeTag(focus: HTMLElement): HTMLElement | null {
  const insertionPoint = getAnchorBeforeTagInsertionPoint(focus);
  if (!insertionPoint) {
    return null;
  }

  const anchor = createAnchor();
  insertionPoint.parent.insertBefore(anchor, focus);
  return anchor;
}

export function getRemovableAnchorBeforeTag(focus: HTMLElement): HTMLElement | null {
  if (isToken(focus) || isLine(focus) || !focus.parentNode) {
    return null;
  }

  const previous = getPreviousSibling(focus, (node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      return true;
    }
    return !(node instanceof Element && isIgnorable(node));
  });

  if (previous instanceof HTMLElement && isAnchor(previous)) {
    return previous;
  }

  if (previous instanceof Text && isWhitespaceTextNode(previous)) {
    const previousBeforeWhitespace = getPreviousSibling(previous, (node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        return true;
      }
      return !(node instanceof Element && isIgnorable(node));
    });
    return previousBeforeWhitespace instanceof HTMLElement && isAnchor(previousBeforeWhitespace)
      ? previousBeforeWhitespace
      : null;
  }

  return null;
}

export function removeAnchorBeforeTag(focus: HTMLElement): HTMLElement | null {
  const anchor = getRemovableAnchorBeforeTag(focus);
  if (!anchor) {
    return null;
  }
  anchor.remove();
  return anchor;
}

export function removeAnchors(el: HTMLElement): HTMLElement[] {
  const anchors = el.querySelectorAll(`.${JSED_ANCHOR_CLASS}`);
  for (const anchor of anchors) {
    anchor.remove();
  }
  return Array.from(anchors) as HTMLElement[];
}

/** Reconcile ANCHOR positions across IGNORABLE siblings while preserving CURSOR history nodes. */
export function anchorize(el: HTMLElement, changes?: NormalizationChanges): HTMLElement[] {
  const anchors = new Set<HTMLElement>();
  const ensureAnchor = (parent: Node, before: ChildNode | null, existing: Node | null) => {
    if (existing instanceof HTMLElement && isAnchor(existing) && isToken(existing)) return existing;
    const anchor = createAnchor();
    if (changes) {
      changes.insertAnchor(anchor, { parent, before });
    } else {
      parent.insertBefore(anchor, before);
    }
    return anchor;
  };
  findNextNode(el, {
    ceiling: el,
    visitStart: true,
    // OPAQUE's are OPAQUE: never DESCEND or anchorize their internals.
    shouldDescend: (node) => isFocusCandidate(node) && !isOpaque(node),
    pre: (node) => {
      // Returning void keeps the walk going; a returned Node would stop it.
      const anchor = anchorizeLeadingSegment(node, ensureAnchor);
      if (anchor) anchors.add(anchor);
    },
    post: (node) => {
      const anchor = anchorizeAfter(
        node,
        node === el ? isSegmentContent : isAnchorBoundaryContent,
        ensureAnchor
      );
      if (anchor) anchors.add(anchor);
    }
  });
  for (const anchor of el.querySelectorAll<HTMLElement>(`.${JSED_ANCHOR_CLASS}`)) {
    if (anchors.has(anchor)) continue;
    if (changes) {
      changes.removeAnchor(anchor);
    } else {
      anchor.remove();
    }
  }
  return [...anchors];
}

function isAnchorBoundaryContent(node: Node): boolean {
  return !isAnchor(node) && isSegmentContent(node);
}

function isSegmentContent(node: Node): boolean {
  return isFocusable(node) || isTokenizableTextNode(node) || isLineSibling(node);
}

function isNonIgnorable(node: Node): boolean {
  return !isIgnorable(node);
}

type EnsureAnchor = (parent: Node, before: ChildNode | null, existing: Node | null) => HTMLElement;

/**
 * Maybe insert ANCHOR at the beginning of the children of node.
 *
 * - Covers leading LINE_SEGMENT's for a line.
 * - Covers the case where the parent is empty, in which case we effectively append an ANCHOR.
 */
function anchorizeLeadingSegment(node: Node, ensureAnchor: EnsureAnchor) {
  if (isFocusable(node) && !isOpaque(node)) {
    const firstRealSib = getNextSibling(node.firstChild, isAnchorBoundaryContent, true);
    if (!firstRealSib) {
      if (node instanceof HTMLElement && !canCreateWithAnchor(node.tagName)) {
        return null;
      }
      // Make anchor the very first thing.
      const existing = getNextSibling(node.firstChild, isNonIgnorable, true);
      return ensureAnchor(node, node.firstChild, existing);
    }
    if (isFocusable(firstRealSib) && isInline(firstRealSib)) {
      if (isImplicitLine(firstRealSib)) {
        // Don't anchorize before an IMPLICIT_LINE.
        return null;
      }
      return ensureAnchor(node, firstRealSib, getPreviousSibling(firstRealSib, isNonIgnorable));
    }
  }
  return null;
}

/**
 * Maybe insert anchor next to node.
 *
 * - covers interstitial LINE_SEGMENT's for a LINE.
 * - covers trailing LINE_SEGMENT's for a LINE.
 */
function anchorizeAfter(
  node: Node,
  isBoundaryContent: (node: Node) => boolean,
  ensureAnchor: EnsureAnchor
) {
  // OPAQUE's are allowed here: the ANCHOR lands in the OPAQUE's parent (after
  // it), not inside it. Anchoring inside an OPAQUE is prevented by the
  // !isOpaque guards in anchorizeLeadingSegment and shouldDescend.
  if (isFocusable(node) && isInline(node)) {
    if (isImplicitLine(node)) {
      // Don't anchorize after an IMPLICIT_LINE.
      return null;
    }
    const parent = node.parentNode;
    if (!parent) return null;
    const nextSib = getNextSibling(node, isBoundaryContent);
    if (!nextSib) {
      // Make anchor the very last thing.
      const existing = getPreviousSibling(parent.lastChild, isNonIgnorable, true);
      return ensureAnchor(parent, null, existing);
    }
    if (isFocusable(nextSib)) {
      return ensureAnchor(parent, nextSib, getPreviousSibling(nextSib, isNonIgnorable));
    }
  }
  return null;
}
