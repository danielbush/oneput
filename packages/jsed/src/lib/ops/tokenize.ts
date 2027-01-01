import { getLine } from '../core/line.js';
import {
  isFocusable,
  isCursorTransparent,
  isToken,
  isTokenizableTextNode,
  isLineSibling,
  isAnchor,
  JSED_TOKEN_CLASS
} from '../core/taxonomy.js';
import { createToken } from './token.js';
import { isSeparatorPart, nullSplitter, type Splitter } from './splitter.js';

/**
 * Replace a text node containing non-whitespace with TOKENs and SEPARATOR text nodes.
 * Whitespace-only and empty text nodes are left as they are, and the result is [].
 */
export function replaceTextNode(child: Node, splitter: Splitter = nullSplitter): HTMLElement[] {
  const el = child.parentNode;
  if (isToken(el)) {
    throw new Error(
      'replaceTextNode: called on existing token - this should not happen we should track what has been tokenized.'
    );
  }
  if (isTokenizableTextNode(child)) {
    const text = child.nodeValue!;
    const parts = splitter(text);
    const frag = document.createDocumentFragment();
    const tokens: HTMLElement[] = [];

    for (const part of parts) {
      if (isSeparatorPart(part)) {
        // Boundary-spacing model: preserve inter-token whitespace as its own
        // text node rather than baking it into TOKEN content.
        frag.appendChild(document.createTextNode(part));
        continue;
      }

      const token = createToken(part);
      frag.appendChild(token);
      tokens.push(token);
    }

    el?.insertBefore(frag, child);
    el?.removeChild(child);
    return tokens;
  }
  return [];
}

/**
 * Recursively tokenize a LINE.
 *
 * Recurses into CURSOR_TRANSPARENT structure — everything the CURSOR would
 * descend through.
 */
function tokenizeLineRec(line: Node, splitter: Splitter): HTMLElement | null {
  if (isToken(line)) {
    return null;
  }

  // Record childNodes before we mutate and convert to array as the NodeList is
  // live!
  const childNodes = Array.from(line.childNodes);
  let first: HTMLElement | null = null;
  for (const child of childNodes) {
    if (isCursorTransparent(child)) {
      const nestedFirst = tokenizeLineRec(child, splitter);
      if (!first) first = nestedFirst;
    } else if (child.nodeType === Node.TEXT_NODE) {
      const tokens = replaceTextNode(child, splitter);
      const token = tokens[0];
      if (token && !first) first = token;
    } else {
      if (!first && isLineSibling(child)) {
        first = child as HTMLElement;
      }
    }
    // OPAQUE's, and other elements: skip but continue loop
  }

  return first;
}

/**
 * Tokenize content that is not yet in the document, so that the text nodes of a live LINE are left
 * alone.
 */
export function tokenizeDetached(root: HTMLElement, splitter: Splitter = nullSplitter): void {
  root.normalize();
  tokenizeLineRec(root, splitter);
}

/** A run of live TOKENs and their SEPARATORs, and the plain Text node that stands in for it. */
export type ParkedRun = {
  text: Text;
  nodes: readonly ChildNode[];
  /** What `text` held when parked; any other value means something else edited it. */
  expectedText: string;
};

/** ANCHORs stay in the document, or the user would have to add them back before editing. */
function isParkable(node: Node): boolean {
  return isToken(node) && !isAnchor(node);
}

/**
 * Swap each run of TOKENs and Text nodes directly inside `parent` for one Text node.
 *
 * Any other node ends a run. A run with no TOKEN is left alone, so a SEPARATOR
 * beside a tombstone keeps its identity.
 */
function parkRuns(parent: Node): ParkedRun[] {
  const parked: ParkedRun[] = [];
  let nodes: ChildNode[] = [];
  const endRun = () => {
    const [first] = nodes;
    if (first && nodes.some(isParkable)) {
      const expectedText = nodes.map((node) => node.textContent).join('');
      const text = document.createTextNode(expectedText);
      first.before(text);
      for (const node of nodes) node.remove();
      parked.push({ text, nodes, expectedText });
    }
    nodes = [];
  };
  for (const child of Array.from(parent.childNodes)) {
    if (isParkable(child) || child.nodeType === Node.TEXT_NODE) nodes.push(child);
    else endRun();
  }
  endRun();
  return parked;
}

/**
 * Tokenize a LINE — recurses into most elements excluding OPAQUE's. Returns the
 * first TOKEN created, or null if there was nothing to tokenize (already
 * tokenized, or no text content).
 *
 * Part of SHALLOW_TOKENIZATION strategy.
 */
export function tokenizeLineAt(
  el: HTMLElement,
  splitter: Splitter = nullSplitter
): HTMLElement | null {
  const line = getLine(el);
  if (!isFocusable(line)) {
    return null;
  }
  line.normalize();
  return tokenizeLineRec(line, splitter);
}

export function tokenizeLineAtTextNode(
  node: Node,
  splitter: Splitter = nullSplitter
): {
  first: HTMLElement | null;
  tokens: HTMLElement[];
  line: HTMLElement;
} {
  const line = getLine(node); // this must come before replaceTextNode
  // Get the associated tokens...
  const tokens = replaceTextNode(node, splitter);
  // Now tokenize anything else in the line...
  const first = tokenizeLineAt(line, splitter);
  return { first, tokens, line };
}

/**
 * Replace the TOKENs of a LINE with plain text, descending only through
 * CURSOR_TRANSPARENT structure as tokenization does.
 *
 * Returns the runs it replaced, so a caller can put the same nodes back.
 */
export function detokenizeLine(el: HTMLElement): ParkedRun[] {
  if (!isFocusable(el)) {
    throw new Error('Can only detokenize a FOCUSABLE');
  }
  const nested = Array.from(el.childNodes).filter((child): child is HTMLElement =>
    isCursorTransparent(child)
  );
  return [...parkRuns(el), ...nested.flatMap(detokenizeLine)];
}

/**
 * Replace every TOKEN anywhere inside `el` with plain text, and return the runs replaced.
 */
export function detokenize(el: HTMLElement): ParkedRun[] {
  const tokens = Array.from(el.querySelectorAll(`.${JSED_TOKEN_CLASS}`)).filter(isParkable);
  const parents = new Set(tokens.map((token) => token.parentNode!));
  return [...parents].flatMap(parkRuns);
}
