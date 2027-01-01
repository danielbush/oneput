import {
  getNextSibling,
  getNextNodeSibling,
  getNextElementSibling,
  getPreviousSibling,
  getPreviousNodeSibling,
  getPreviousElementSibling
} from '../core/sibling.js';
import { findNextNode } from '../core/walk2.js';
import {
  isIgnorable,
  isImplicitLine,
  isInlineFlow,
  isInlineOpaque,
  isInlineOpaqueOrVoid,
  isOpaque,
  isLine,
  isToken,
  isWhitespaceTextNode,
  JSED_DELETED_CLASS,
  JSED_DELETED_SPACE_CLASS,
  JSED_IGNORE_CLASS
} from '../core/taxonomy.js';

// #region Separator (Space) utils

export type RemoveSeparator = {
  op: 'remove-separator';
  container: HTMLElement;
  separator: Text;
};

/**
 * Remove separator and record position.
 *
 * It's convenient to track them when removing/restoring tokens.
 */
export function removeSeparator(separator: Text): RemoveSeparator {
  const container = separator.ownerDocument.createElement('template');
  container.classList.add(JSED_IGNORE_CLASS);
  container.classList.add(JSED_DELETED_CLASS);
  container.classList.add(JSED_DELETED_SPACE_CLASS);
  separator.before(container);
  container.appendChild(separator);
  return {
    op: 'remove-separator',
    container,
    separator
  };
}

/**
 * Reverse removeSeparator, restoring the space as normal text.
 */
export function undoRemoveSeparator(op: RemoveSeparator) {
  const { container, separator } = op;
  container.before(separator);
  container.remove();
}

/**
 * Similar to removeSeparator.
 */
export function redoRemoveSeparator(op: RemoveSeparator) {
  const { container, separator } = op;
  separator.before(container);
  container.appendChild(separator);
}

export type RemoveSeparatorsAround = {
  nextSeparator: false | RemoveSeparator;
  previousSeparator: false | RemoveSeparator;
};

/**
 * Collapse the SEPARATORs left around `removed`, which must already be
 * IGNORABLE: a removed TOKEN or the DELETE_MARKER of a removed element.
 */
export function removeSeparatorsAround(removed: HTMLElement): RemoveSeparatorsAround {
  const separatorBefore = getSeparatorBefore(removed);
  const separatorAfter = getSeparatorAfter(removed);
  // The SEPARATOR after goes when it would be one of a pair, or leading, or
  // trailing. With no SEPARATOR before (a SYNTACTIC_SPLIT boundary, such as
  // `.` in "abc. def") it is the only gap between the neighbours: it stays,
  // giving "abc def", not "abcdef". Leading and trailing look past
  // IMPLICIT_LINE and INLINE_FLOW boundaries.
  const removeNextSeparator =
    !!separatorAfter &&
    (!!separatorBefore || !isNeededBefore(removed) || !isNeededAfter(separatorAfter));
  const removePreviousSeparator =
    !!separatorBefore && (!isNeededAfter(separatorBefore) || !isNeededBefore(separatorBefore));

  // Collapse paired separators down to one.
  return {
    nextSeparator: removeNextSeparator && removeSeparator(separatorAfter),
    previousSeparator: removePreviousSeparator && removeSeparator(separatorBefore)
  };
}

export function undoRemoveSeparatorsAround(op: RemoveSeparatorsAround) {
  if (op.nextSeparator) {
    undoRemoveSeparator(op.nextSeparator);
  }
  if (op.previousSeparator) {
    undoRemoveSeparator(op.previousSeparator);
  }
}

export function redoRemoveSeparatorsAround(op: RemoveSeparatorsAround) {
  if (op.nextSeparator) {
    redoRemoveSeparator(op.nextSeparator);
  }
  if (op.previousSeparator) {
    redoRemoveSeparator(op.previousSeparator);
  }
}

export function getSeparatorBefore(token: HTMLElement): Text | null {
  const prev = getPreviousNodeSibling(token);
  return isWhitespaceTextNode(prev) ? prev : null;
}

export function getSeparatorAfter(token: HTMLElement): Text | null {
  const next = getNextNodeSibling(token);
  return isWhitespaceTextNode(next) ? next : null;
}

/** IMPLICIT_LINE and INLINE_FLOW boundaries do not break the text that a SEPARATOR spaces. */
function continuesText(el: Element | null): el is Element {
  // A <br> can report an inline display, but it breaks the line.
  return !!el && el.tagName !== 'BR' && (isImplicitLine(el) || isInlineFlow(el));
}

/** A comment renders nothing, so it neither joins nor spaces text. */
function isRendered(node: Node): boolean {
  return node.nodeType !== Node.COMMENT_NODE && !isIgnorable(node);
}

/** Whether a neighbour is part of the same run of text, unlike a block element. */
function joinsText(node: Node): boolean {
  return !(node instanceof Element) || continuesText(node) || isToken(node) || isInlineOpaque(node);
}

/** Whether `separator` is still needed to space it from what precedes it. */
export function isNeededBefore(separator: Node): boolean {
  if (getPreviousSibling(separator, isRendered)) return true;
  for (let el = separator.parentElement; continuesText(el); el = el.parentElement) {
    const previous = getPreviousSibling(el, isRendered);
    if (previous) return joinsText(previous) && !subtreeEndsWithWhitespace(previous);
  }
  return false;
}

/** Whether `separator` is still needed to space it from what follows it. */
export function isNeededAfter(separator: Node): boolean {
  if (getNextSibling(separator, isRendered)) return true;
  for (let el = separator.parentElement; continuesText(el); el = el.parentElement) {
    const next = getNextSibling(el, isRendered);
    if (next) return joinsText(next) && !subtreeStartsWithWhitespace(next);
  }
  return false;
}

/** The SEPARATORs from `token` to `next`, when nothing else lies between them in the text. */
export function getSeparatorsBetween(token: HTMLElement, next: HTMLElement): Text[] {
  const separators: Text[] = [];
  const stop = findNextNode(token, {
    ceiling: token.getRootNode(),
    shouldDescend: (node) => !isToken(node) && !isOpaque(node) && !isIgnorable(node),
    pre: (node) => {
      if (isWhitespaceTextNode(node)) {
        separators.push(node as Text);
        return null;
      }
      const passable =
        node instanceof Element && continuesText(node) && !isInlineOpaqueOrVoid(node);
      return isRendered(node) && !passable ? node : null;
    },
    // Leaving a block ends the run of text.
    post: (node) =>
      node instanceof Element && !isIgnorable(node) && !continuesText(node) ? node : null
  });
  return stop === next ? separators : [];
}

/**
 * Ensure there is a whitespace separator immediately before the TOKEN.
 */
export function ensureSeparatorBefore(token: HTMLElement, value = ' '): Text {
  const existing = getSeparatorBefore(token);
  if (existing) {
    return existing;
  }
  const separator = document.createTextNode(value);
  token.parentNode?.insertBefore(separator, token);
  return separator;
}

export type InsertSeparatorAfter = {
  action: 'insert-separator-after';
  separator: Text;
  after: HTMLElement;
};

/**
 * Ensure there is a whitespace separator immediately after the TOKEN.
 *
 * Used for default inter-TOKEN spacing.
 */
export function ensureSeparatorAfter(token: HTMLElement, value = ' '): InsertSeparatorAfter | null {
  const existing = getSeparatorAfter(token);
  if (existing) {
    return null;
  }
  const separator = document.createTextNode(value);
  token.parentNode?.insertBefore(separator, token.nextSibling);
  return {
    action: 'insert-separator-after',
    after: token,
    separator
  };
}

/**
 * A SEPARATOR that an edit inserted, so that undo can remove it again.
 */
export type InsertedSeparator = {
  separator: Text;
  removed?: RemoveSeparator;
};

/**
 * Insert a SEPARATOR immediately before `token`.
 */
export function insertSeparatorBefore(token: HTMLElement, value = ' '): InsertedSeparator {
  const separator = token.ownerDocument.createTextNode(value);
  token.before(separator);
  return { separator };
}

/**
 * Insert a SEPARATOR immediately after `token`.
 */
export function insertSeparatorAfter(token: HTMLElement, value = ' '): InsertedSeparator {
  const separator = token.ownerDocument.createTextNode(value);
  token.after(separator);
  return { separator };
}

/**
 * Remove an inserted SEPARATOR, keeping its place (DOM_RETENTION).
 */
export function undoInsertSeparator(op: InsertedSeparator | undefined): void {
  if (op) op.removed = removeSeparator(op.separator);
}

export function redoInsertSeparator(op: InsertedSeparator | undefined): void {
  if (op?.removed) undoRemoveSeparator(op.removed);
}

/**
 * Remove the whitespace separator immediately before the TOKEN, if present.
 */
export function removeSeparatorBefore(token: HTMLElement): void {
  const separator = getSeparatorBefore(token);
  separator?.parentNode?.removeChild(separator);
}

/**
 * Remove the whitespace separator immediately after the TOKEN, if present.
 */
export function removeSeparatorAfter(token: HTMLElement): void {
  const separator = getSeparatorAfter(token);
  separator?.parentNode?.removeChild(separator);
}

// #endregion

// #region Leading / Trailing Space (tokens)

function subtreeEndsWithWhitespace(node: Node): boolean {
  if (node instanceof Text) {
    return /\s$/.test(node.nodeValue ?? '');
  }

  if (!(node instanceof Element) || isIgnorable(node)) {
    return false;
  }

  const children = Array.from(node.childNodes).reverse();
  for (const child of children) {
    if (!isRendered(child)) {
      continue;
    }
    return subtreeEndsWithWhitespace(child);
  }

  return false;
}

function subtreeStartsWithWhitespace(node: Node): boolean {
  if (node instanceof Text) {
    return /^\s/.test(node.nodeValue ?? '');
  }

  if (!(node instanceof Element) || isIgnorable(node)) {
    return false;
  }

  for (const child of node.childNodes) {
    if (!isRendered(child)) {
      continue;
    }
    return subtreeStartsWithWhitespace(child);
  }

  return false;
}

function removeLeadingSpaceNode(textNode: Text): Text | null {
  const value = textNode.nodeValue ?? '';
  if (!/^\s/.test(value)) {
    return null;
  }
  textNode.parentNode?.removeChild(textNode);
  return textNode;
}

function removeTrailingSpaceNode(textNode: Text): Text | null {
  const value = textNode.nodeValue ?? '';
  if (!/\s$/.test(value)) {
    return null;
  }
  textNode.parentNode?.removeChild(textNode);
  return textNode;
}

export function canInsertSpaceBeforeToken(token: HTMLElement): boolean {
  if (!isToken(token) || !token.parentNode || getSeparatorBefore(token)) {
    return false;
  }

  const previous = getPreviousElementSibling(token);
  if (
    !previous ||
    isToken(previous) ||
    (isInlineFlow(previous) && subtreeEndsWithWhitespace(previous))
  ) {
    return false;
  }

  return true;
}

export function insertSpaceBeforeToken(token: HTMLElement, value = ' '): Text | null {
  if (!canInsertSpaceBeforeToken(token) || !token.parentNode) {
    return null;
  }

  const space = document.createTextNode(value);
  token.parentNode.insertBefore(space, token);
  return space;
}

export function getRemovableSpaceBeforeToken(token: HTMLElement): Text | null {
  if (!isToken(token)) {
    return null;
  }

  const separator = getSeparatorBefore(token);
  if (!separator) {
    return null;
  }

  const previous = getPreviousElementSibling(token);
  if (!previous || isToken(previous)) {
    return null;
  }

  return separator;
}

export function removeSpaceBeforeToken(token: HTMLElement): boolean {
  const separator = getRemovableSpaceBeforeToken(token);
  if (!separator) {
    return false;
  }

  return !!removeTrailingSpaceNode(separator);
}

export function canInsertSpaceAfterToken(token: HTMLElement): boolean {
  if (!isToken(token) || !token.parentNode || getSeparatorAfter(token)) {
    return false;
  }

  const next = getNextElementSibling(token);
  if (!next || isToken(next) || (isInlineFlow(next) && subtreeStartsWithWhitespace(next))) {
    return false;
  }

  return true;
}

export function insertSpaceAfterToken(token: HTMLElement, value = ' '): Text | null {
  if (!canInsertSpaceAfterToken(token) || !token.parentNode) {
    return null;
  }

  const space = document.createTextNode(value);
  token.parentNode.insertBefore(space, token.nextSibling);
  return space;
}

export function getRemovableSpaceAfterToken(token: HTMLElement): Text | null {
  if (!isToken(token)) {
    return null;
  }

  const separator = getSeparatorAfter(token);
  if (!separator) {
    return null;
  }

  const next = getNextElementSibling(token);
  if (!next || isToken(next)) {
    return null;
  }

  return separator;
}

export function removeSpaceAfterToken(token: HTMLElement): boolean {
  const separator = getRemovableSpaceAfterToken(token);
  if (!separator) {
    return false;
  }

  return !!removeLeadingSpaceNode(separator);
}

// #endregion

// #region Leading / Trailing Space (tags)

/**
 * Whether a whitespace text node can be inserted immediately after a focused
 * tag.
 *
 * IGNORABLE siblings are skipped. A non-whitespace text node is a valid
 * insertion target as long as it does not already begin with whitespace. A
 * TOKEN is also a valid insertion target when no separator already represents
 * the boundary.
 */
export function canInsertSpaceAfterTag(focus: HTMLElement): boolean {
  if (isToken(focus) || isLine(focus) || !focus.parentNode) {
    return false;
  }

  const next = getNextSibling(focus, (node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      return true;
    }
    return !(node instanceof Element && isIgnorable(node));
  });

  if (next?.nodeType === Node.TEXT_NODE) {
    const text = next.textContent ?? '';
    return !/^\s/.test(text);
  }

  if (next && !(next instanceof HTMLElement)) {
    return false;
  }

  if (next && isImplicitLine(next)) {
    return false;
  }

  return !!next;
}

export function insertSpaceAfterTag(focus: HTMLElement, value = ' '): Text | null {
  if (!canInsertSpaceAfterTag(focus) || !focus.parentNode) {
    return null;
  }

  const next = getNextSibling(focus, (node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      return true;
    }
    return !(node instanceof Element && isIgnorable(node));
  });

  const space = document.createTextNode(value);
  focus.parentNode.insertBefore(space, next);
  return space;
}

export function getRemovableSpaceAfterTag(focus: HTMLElement): Text | null {
  if (isToken(focus) || isLine(focus) || !focus.parentNode) {
    return null;
  }

  const next = getNextSibling(focus, (node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      return true;
    }
    return !(node instanceof Element && isIgnorable(node));
  });

  if (next instanceof Text) {
    return /^\s/.test(next.nodeValue ?? '') ? next : null;
  }

  if (next && !(next instanceof HTMLElement)) {
    return null;
  }

  if (next && isImplicitLine(next)) {
    return null;
  }

  return null;
}

export function removeSpaceAfterTag(focus: HTMLElement): boolean {
  const textNode = getRemovableSpaceAfterTag(focus);
  if (!textNode) {
    return false;
  }

  return !!removeLeadingSpaceNode(textNode);
}

/**
 * Whether a whitespace text node can be inserted immediately before a focused
 * tag.
 *
 * IGNORABLE siblings are skipped. A non-whitespace text node is a valid
 * insertion target as long as it does not already end with whitespace. A
 * TOKEN is also a valid insertion target when no separator already represents
 * the boundary.
 */
export function canInsertSpaceBeforeTag(focus: HTMLElement): boolean {
  if (isToken(focus) || isLine(focus) || !focus.parentNode) {
    return false;
  }

  const previous = getPreviousSibling(focus, (node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      return true;
    }
    return !(node instanceof Element && isIgnorable(node));
  });

  if (previous?.nodeType === Node.TEXT_NODE) {
    const text = previous.textContent ?? '';
    return !/\s$/.test(text);
  }

  if (previous && !(previous instanceof HTMLElement)) {
    return false;
  }

  if (previous && isImplicitLine(previous)) {
    return false;
  }

  return !!previous;
}

export function insertSpaceBeforeTag(focus: HTMLElement, value = ' '): Text | null {
  if (!canInsertSpaceBeforeTag(focus) || !focus.parentNode) {
    return null;
  }

  const space = document.createTextNode(value);
  focus.parentNode.insertBefore(space, focus);
  return space;
}

export function getRemovableSpaceBeforeTag(focus: HTMLElement): Text | null {
  if (isToken(focus) || isLine(focus) || !focus.parentNode) {
    return null;
  }

  const previous = getPreviousSibling(focus, (node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      return true;
    }
    return !(node instanceof Element && isIgnorable(node));
  });

  if (previous instanceof Text) {
    return /\s$/.test(previous.nodeValue ?? '') ? previous : null;
  }

  if (previous && !(previous instanceof HTMLElement)) {
    return null;
  }

  if (previous && isImplicitLine(previous)) {
    return null;
  }

  return null;
}

export function removeSpaceBeforeTag(focus: HTMLElement): boolean {
  const textNode = getRemovableSpaceBeforeTag(focus);
  if (!textNode) {
    return false;
  }

  return !!removeTrailingSpaceNode(textNode);
}

// #endregion
