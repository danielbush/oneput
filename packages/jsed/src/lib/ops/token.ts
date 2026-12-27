import { createElementDeleteMarker } from './focusable/retention.js';
import { canWrapNodeWith } from '../core/dom-rules.js';
import {
  isToken,
  isAnchor,
  isLineSibling,
  isSelectionWrapper,
  JSED_TOKEN_PADDED,
  JSED_TOKEN_CLASS,
  JSED_TOKEN_COLLAPSED,
  JSED_DELETED_CLASS,
  JSED_IGNORE_CLASS,
  JSED_ANCHOR_CLASS
} from '../core/taxonomy.js';
import { getPreviousTokenSibling, getNextTokenSibling } from '../core/sibling.js';
import {
  ensureSeparatorAfter,
  ensureSeparatorBefore,
  getSeparatorAfter,
  getSeparatorBefore,
  isNeededAfter,
  isNeededBefore,
  removeSeparatorAfter,
  removeSeparatorBefore,
  removeSeparator,
  undoRemoveSeparator,
  type RemoveSeparator,
  redoRemoveSeparator,
  type InsertSeparatorAfter
} from './space.js';
import { isLastText } from '../core/lineSegment.js';
import { createAnchor } from './anchor.js';

export function getValue(token: Node): string {
  validate(token);
  if (isAnchor(token)) {
    return '';
  }
  return token.firstChild!.nodeValue as string;
}

/** The element that holds the TOKEN in the document, looking past a SELECTION_WRAPPER. */
export function getParent(el: HTMLElement): HTMLElement {
  if (!isToken(el)) {
    throw new Error('getParent: called on non-token');
  }
  let par = el.parentElement;
  if (isSelectionWrapper(par)) {
    par = par!.parentElement;
  }
  if (!par) {
    throw new Error(
      'getParent: token has no parentElement is it attached to the dom or is it an HTML element?'
    );
  }
  return par;
}

/**
 * Create a TOKEN .
 *
 * @param text Should be non-whitespace
 */
export function createToken(text?: string): HTMLElement {
  const el = document.createElement('span');
  el.classList.add(JSED_TOKEN_CLASS);
  if (text) {
    el.appendChild(document.createTextNode(text));
  }
  return el;
}

/**
 * Assumes `isToken` is true, but checks for weird invalid states that might occur
 */
function validate(token: Node): void {
  if (isAnchor(token)) {
    return;
  }
  if (!token.firstChild) {
    throw new Error('token has no text');
  }
  if (token.firstChild.nodeType !== Node.TEXT_NODE) {
    throw new Error('first child should be a text node');
  }
}

// #region Insert / Remove

export type InsertTokenAfter = {
  action: 'insert-token-after';
  token: HTMLElement;
  after: HTMLElement;
  separatorAfter: InsertSeparatorAfter | null;
  removedToken?: RemoveToken;
  removedSeparatorAfter?: RemoveSeparator;
};

export type InsertTokenBefore = {
  action: 'insert-token-before';
  token: HTMLElement;
  after: HTMLElement;
  separatorAfter: InsertSeparatorAfter | null;
  removedToken?: RemoveToken;
  removedSeparatorAfter?: RemoveSeparator;
};

/**
 * Insert a TOKEN immediately after `existing`.
 *
 * `separator` controls the gap between the two. Pass false for a
 * SYNTACTIC_SPLIT boundary — `foo-bar` is three TOKEN's that must still render
 * as one word. Defaults to true, the whitespace case.
 */
export function insertAfter(
  toInsert: HTMLElement,
  existing: HTMLElement,
  { separator = true }: { separator?: boolean } = {}
): InsertTokenAfter {
  if (!existing.parentNode) {
    throw new Error('parentNode not found');
  }
  existing.after(toInsert);
  const result = separator ? ensureSeparatorAfter(existing) : null;
  return {
    action: 'insert-token-after',
    token: toInsert,
    after: existing,
    separatorAfter: result
  };
}

export function undoInsertAfter(op: InsertTokenAfter) {
  const { separatorAfter, token } = op;
  op.removedToken = removeToken(token, false);
  if (separatorAfter) {
    op.removedSeparatorAfter = removeSeparator(separatorAfter?.separator);
  }
}

export function redoInsertAfter(op: InsertTokenAfter) {
  const { removedToken, removedSeparatorAfter } = op;
  if (removedToken) {
    undoRemoveToken(removedToken);
  }
  if (removedSeparatorAfter) {
    undoRemoveSeparator(removedSeparatorAfter);
  }
}

/**
 * Insert a TOKEN immediately before `existing`.
 *
 * `separator` controls the gap between the two — see {@link insertAfter}.
 */
export function insertBefore(
  toInsert: HTMLElement,
  existing: HTMLElement,
  { separator = true }: { separator?: boolean } = {}
): InsertTokenBefore {
  if (!existing.parentNode) {
    throw new Error('parentNode not found');
  }
  existing.before(toInsert);
  const result = separator ? ensureSeparatorAfter(toInsert) : null;
  return {
    action: 'insert-token-before',
    token: toInsert,
    after: existing,
    separatorAfter: result
  };
}

export function undoInsertBefore(op: InsertTokenBefore) {
  const { separatorAfter, token } = op;
  op.removedToken = removeToken(token, false);
  if (separatorAfter) {
    op.removedSeparatorAfter = removeSeparator(separatorAfter?.separator);
  }
}

export function redoInsertBefore(op: InsertTokenBefore) {
  const { removedToken, removedSeparatorAfter } = op;
  if (removedToken) {
    undoRemoveToken(removedToken);
  }
  if (removedSeparatorAfter) {
    undoRemoveSeparator(removedSeparatorAfter);
  }
}

export type ReplaceText = {
  action: 'replace-text';
  token: HTMLElement;
  text: Text;
  /** null when the previous state was a childless ANCHOR. */
  before: string | null;
  after: string;
};

/**
 * Replaces the text of the existing token.
 *
 * An ANCHOR becomes a TOKEN in place. Replay preserves the seat and restores
 * the childless ANCHOR on undo.
 *
 * In the boundary-spacing model this only updates visible TOKEN text. Spacing
 * before / after the TOKEN is managed by adjacent separator text nodes.
 */
export function replaceText(token: HTMLElement, val: string): ReplaceText {
  validate(token);
  const before = isAnchor(token) ? null : getValue(token);
  const text =
    before === null ? token.ownerDocument.createTextNode('') : (token.firstChild as Text);
  const op: ReplaceText = {
    action: 'replace-text',
    token,
    text,
    before,
    after: val.trim()
  };
  applyReplaceText(op);
  return op;
}

export function undoReplaceText(op: ReplaceText) {
  const { before, text, token } = op;
  if (before === null) {
    text.remove();
    token.classList.replace(JSED_TOKEN_CLASS, JSED_ANCHOR_CLASS);
  } else {
    text.data = before;
  }
}

export function redoReplaceText(op: ReplaceText) {
  applyReplaceText(op);
}

function applyReplaceText(op: ReplaceText) {
  const { after, before, text, token } = op;
  text.data = after;
  if (before === null) {
    token.classList.replace(JSED_ANCHOR_CLASS, JSED_TOKEN_CLASS);
    token.append(text);
  }
}

export type RemoveTokenAll = RemoveToken | AnchorizeToken;

export type RemoveToken = {
  action: 'delete-token';
  token: HTMLElement;
  nextSeparator: false | RemoveSeparator;
  previousSeparator: false | RemoveSeparator;
};

export type AnchorizeToken = {
  action: 'anchorize-token';
  removedToken: RemoveToken;
  anchor: HTMLElement;
};

/** The TOKENs that undoing or redoing a removal uses. */
export function removedTokenNodes(op: RemoveTokenAll): HTMLElement[] {
  return op.action === 'anchorize-token' ? [op.removedToken.token, op.anchor] : [op.token];
}

/**
 * If token is last in LINE_SEGMENT, anchorize it and don't flip any
 * SEPARATOR's.
 *
 * Technical note: remove could remove an ANCHOR in which case we're treating
 * the ANCHOR as content.  At the time of doing this, the CURSOR checks if it's
 * on an ANCHOR and doesn't call remove.
 */
export function remove(token: HTMLElement, anchorize = true): RemoveTokenAll {
  const parentNode = token.parentNode;
  if (!parentNode) {
    throw new Error('remove: token has no parentNode');
  }

  if (anchorize && isLastText(token)) {
    const anchor = createAnchor();
    token.before(anchor);
    const result = removeToken(token, false);
    return {
      action: 'anchorize-token',
      removedToken: result,
      anchor
    };
  }

  return removeToken(token, true);
}

export function undoRemove(op: RemoveTokenAll) {
  if (op.action === 'anchorize-token') {
    // Convert anchor back to token.
    const { anchor, removedToken } = op;
    anchor.remove();
    undoRemoveToken(removedToken);
    return;
  }
  undoRemoveToken(op);
}

/**
 * Similar to remove.
 */
export function redoRemove(op: RemoveTokenAll) {
  if (op.action === 'anchorize-token') {
    const { anchor, removedToken } = op;
    removedToken.token.before(anchor);
    redoRemoveToken(removedToken);
    return;
  }
  redoRemoveToken(op);
}

/**
 * Low-level utility for flipping tokens.
 */
function removeToken(token: HTMLElement, removeSeparators: boolean = true): RemoveToken {
  token.classList.add(JSED_DELETED_CLASS);
  token.classList.add(JSED_IGNORE_CLASS);
  let nextSeparator: RemoveSeparator | false = false;
  let previousSeparator: RemoveSeparator | false = false;

  if (removeSeparators) {
    // Scan space nodes
    const separatorBefore = getSeparatorBefore(token);
    const separatorAfter = getSeparatorAfter(token);
    // The SEPARATOR after goes when it would be one of a pair, or leading, or
    // trailing. With no SEPARATOR before (a SYNTACTIC_SPLIT boundary, such as
    // `.` in "abc. def") it is the only gap between the neighbours: it stays,
    // giving "abc def", not "abcdef". Leading and trailing look past
    // IMPLICIT_LINE and INLINE_FLOW boundaries.
    const removeNextSeparator =
      !!separatorAfter &&
      (!!separatorBefore || !isNeededBefore(token) || !isNeededAfter(separatorAfter));
    const removePreviousSeparator =
      !!separatorBefore && (!isNeededAfter(separatorBefore) || !isNeededBefore(separatorBefore));

    // Collapse paired separators down to one.
    nextSeparator = removeNextSeparator && removeSeparator(separatorAfter);
    previousSeparator = removePreviousSeparator && removeSeparator(separatorBefore);
  }

  return {
    action: 'delete-token',
    token,
    nextSeparator,
    previousSeparator
  };
}

function undoRemoveToken(op: RemoveToken) {
  const { token } = op;
  token.classList.remove(JSED_DELETED_CLASS);
  token.classList.remove(JSED_IGNORE_CLASS);
  if (op.nextSeparator) {
    undoRemoveSeparator(op.nextSeparator);
  }
  if (op.previousSeparator) {
    undoRemoveSeparator(op.previousSeparator);
  }
}

/**
 * Similar to removeToken.
 */
function redoRemoveToken(op: RemoveToken) {
  const { token } = op;
  token.classList.add(JSED_DELETED_CLASS);
  token.classList.add(JSED_IGNORE_CLASS);
  if (op.nextSeparator) {
    redoRemoveSeparator(op.nextSeparator);
  }
  if (op.previousSeparator) {
    redoRemoveSeparator(op.previousSeparator);
  }
}

// #endregion

// #region Wrapping

/**
 * An ANCHOR is an ephemeral placeholder, not authored content, so wrapping one
 * would only leave an empty wrapper.
 */
export function canWrapLineSibling(
  lineSibling: HTMLElement,
  tagName: string,
  attributes?: Readonly<Record<string, string>>
): boolean {
  if (!isLineSibling(lineSibling) || isAnchor(lineSibling) || !lineSibling.parentElement) {
    return false;
  }
  return canWrapNodeWith(lineSibling, tagName, attributes);
}

export type WrapLineSibling = {
  action: 'wrap-line-sibling';
  lineSibling: HTMLElement;
  wrapper: HTMLElement;
  /** Holds the LINE_SIBLING's seat inside the wrapper while undone. */
  marker?: HTMLElement;
};

/**
 * Wrap a LINE_SIBLING in a new FOCUSABLE element while keeping the target itself
 * intact, so the active CURSOR can stay seated on the same LINE_SIBLING.
 */
export function wrapLineSiblingWithTag(
  lineSibling: HTMLElement,
  tagName: string,
  attributes?: Readonly<Record<string, string>>
): WrapLineSibling | void {
  const normalized = tagName.toLowerCase();
  if (!normalized || !canWrapLineSibling(lineSibling, normalized, attributes)) {
    return;
  }

  const wrapper = lineSibling.ownerDocument.createElement(normalized);
  for (const [name, value] of Object.entries(attributes ?? {})) {
    wrapper.setAttribute(name, value);
  }
  lineSibling.before(wrapper);
  wrapper.appendChild(lineSibling);
  return {
    action: 'wrap-line-sibling',
    lineSibling,
    wrapper: wrapper
  };
}

/**
 * Unwrap, leaving a DELETE_MARKER in the wrapper where the LINE_SIBLING sat so
 * redo restores its exact position among any retained tombstones.
 */
export function undoWrapLineSiblingWithTag(op: WrapLineSibling) {
  const marker = createElementDeleteMarker(op.lineSibling.ownerDocument);
  op.lineSibling.before(marker);
  op.wrapper.before(op.lineSibling);
  op.wrapper.remove();
  op.marker = marker;
}

export function redoWrapLineSiblingWithTag(op: WrapLineSibling) {
  const marker = op.marker;
  if (!marker) {
    throw new Error('redoWrapLineSiblingWithTag: no marker; undo has not run');
  }
  op.lineSibling.after(op.wrapper);
  marker.before(op.lineSibling);
  marker.remove();
  op.marker = undefined;
}

// #endregion

// #region Join

export function joinNext(token: HTMLElement): void {
  const next = getNextTokenSibling(token);
  if (!next) {
    return;
  }
  const nextSeparatorValue = getSeparatorAfter(next)?.nodeValue ?? null;
  const val = getValue(token);
  const nextVal = getValue(next);
  replaceText(token, val + nextVal);
  removeSeparatorAfter(token);
  remove(next);
  if (nextSeparatorValue) {
    ensureSeparatorAfter(token, nextSeparatorValue);
    token.classList.remove(JSED_TOKEN_COLLAPSED);
  } else {
    token.classList.add(JSED_TOKEN_COLLAPSED);
  }
}

export function joinPrevious(token: HTMLElement): void {
  const prev = getPreviousTokenSibling(token);
  if (!prev) {
    return;
  }
  const prevSeparatorValue = getSeparatorBefore(prev)?.nodeValue ?? null;
  const val = getValue(token);
  const prevVal = getValue(prev);
  replaceText(token, prevVal + val);
  removeSeparatorBefore(token);
  remove(prev);
  if (prevSeparatorValue) {
    ensureSeparatorBefore(token, prevSeparatorValue);
    token.classList.add(JSED_TOKEN_PADDED);
  } else {
    token.classList.remove(JSED_TOKEN_PADDED);
  }
}

// #endregion
