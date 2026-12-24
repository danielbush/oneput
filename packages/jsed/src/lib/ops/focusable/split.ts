/**
 * SPLIT_BY_TOKEN — divide an element at a child boundary, moving the forward run
 * into a new peer.
 *
 * The single-level ops (`splitAfterChild`/`splitBeforeChild`) create one peer.
 * The recursive ops climb from the child to a ceiling, splitting each level in
 * turn so a deeply nested boundary becomes two parallel trees — this is what
 * pressing Enter inside `ul > li > p` has to do.
 *
 * UNIQUE_ATTRIBUTES stay on the original element, unless the split leaves it
 * without content, in which case they move to the peer with the content.
 *
 * A split is undone by folding each peer's children back into its parent, and
 * the peer itself is retained via DOM_RETENTION so redo restores the exact same
 * element rather than a fresh clone.
 */
import {
  isAnchor,
  isIgnorableNode,
  isImplicitLine,
  isTokenizableTextNode
} from '../../core/taxonomy.js';
import { createImplicitLine } from '../implicitLine.js';
import { cloneShell } from './cloneShell.js';
import { createElement } from './create.js';
import {
  createElementDeleteMarker,
  restoreRetainedElement,
  retainElementPosition
} from './retention.js';
import { DEFAULT_UNIQUE_ATTRIBUTES } from '../../core/uniqueAttributes.js';
import { moveAttributes } from '../attributes.js';

export function splitParentBefore(el: HTMLElement): void {
  const parent = el.parentElement;
  if (!parent) {
    throw new Error('splitParentBefore: Element has no parent');
  }
  const prevPar = createElement(
    { tagName: parent.tagName.toLowerCase() },
    {
      addAnchors: false
    }
  ) as HTMLElement;
  parent.insertAdjacentElement('beforebegin', prevPar);
  for (let sib = el.previousSibling; sib; ) {
    const prevSib = sib.previousSibling;
    prevPar.insertBefore(sib, prevPar.firstChild);
    sib = prevSib;
  }
}

function createSplitPeer(parent: HTMLElement, uniqueAttributes: readonly string[]): HTMLElement {
  return isImplicitLine(parent) ? createImplicitLine() : cloneShell(parent, uniqueAttributes);
}

/**
 * Whether `element` holds anything authored. `emptied` are the wrappers this
 * split has already left without content.
 */
function hasContent(element: HTMLElement, emptied: ReadonlySet<Node>): boolean {
  return Array.from(element.childNodes).some((node) =>
    node instanceof Element
      ? !isIgnorableNode(node) && !isAnchor(node) && !emptied.has(node)
      : isTokenizableTextNode(node)
  );
}

/**
 * `child` belongs to `parent`.
 */
export type SplitAfterAction = {
  action: 'split-after-child';
  child: HTMLElement;
  parent: HTMLElement;
  peer: HTMLElement;
  marker: HTMLElement;
  /** Holds the split boundary inside `parent` while undone. */
  boundary: HTMLElement;
  /** UNIQUE_ATTRIBUTES that moved from `parent` to `peer`. */
  movedAttributes: readonly string[];
};
/**
 * `child` belongs to `peer`.
 */
export type SplitBeforeAction = {
  action: 'split-before-child';
  child: HTMLElement;
  parent: HTMLElement;
  peer: HTMLElement;
  marker: HTMLElement;
  /** Holds the split boundary inside `parent` while undone. */
  boundary: HTMLElement;
  /** UNIQUE_ATTRIBUTES that moved from `parent` to `peer`. */
  movedAttributes: readonly string[];
};
export type SplitAction = SplitAfterAction | SplitBeforeAction;
export type RecursiveSplitAfterAction = {
  action: 'recursive-split-after-child';
  splits: SplitAction[];
  /**
   * The lowest split point which is relevant when we split at a TOKEN via the CURSOR.
   */
  bottomSplit: SplitAction;
  topSplit: SplitAction;
};
export type RecursiveSplitBeforeAction = {
  action: 'recursive-split-before-child';
  splits: SplitAction[];
  /**
   * The lowest split point which is relevant when we split at a TOKEN via the CURSOR.
   */
  bottomSplit: SplitAction;
  topSplit: SplitAction;
};

/**
 * Split `child`'s parent at the child boundary, moving the forward run into a
 * new peer after the parent.
 *
 * `includeChild` true moves the child too (before); false leaves it in the
 * parent (after).
 */
function splitAtChild(
  child: HTMLElement,
  includeChild: boolean,
  uniqueAttributes: readonly string[],
  emptied: Set<Node>
): Omit<SplitAction, 'action'> {
  const parent = child.parentElement;
  if (!parent) {
    throw new Error(`child ${child} has no parentElement`);
  }
  const peer = createSplitPeer(parent, uniqueAttributes);
  parent.insertAdjacentElement('afterend', peer);
  let c: Node | null = includeChild ? child : child.nextSibling;
  while (c) {
    const next = c.nextSibling;
    peer.append(c);
    c = next;
  }
  const parentHasContent = hasContent(parent, emptied);
  const peerHasContent = hasContent(peer, emptied);
  const movedAttributes =
    !parentHasContent && peerHasContent ? moveAttributes(parent, peer, uniqueAttributes) : [];
  if (!parentHasContent) emptied.add(parent);
  if (!peerHasContent) emptied.add(peer);
  return {
    child,
    parent,
    peer,
    marker: createElementDeleteMarker(peer.ownerDocument),
    boundary: createElementDeleteMarker(peer.ownerDocument),
    movedAttributes
  };
}

export function splitAfterChild(
  child: HTMLElement,
  uniqueAttributes: readonly string[] = DEFAULT_UNIQUE_ATTRIBUTES,
  emptied: Set<Node> = new Set()
): SplitAfterAction {
  return {
    action: 'split-after-child',
    ...splitAtChild(child, false, uniqueAttributes, emptied)
  };
}

export function splitBeforeChild(
  child: HTMLElement,
  uniqueAttributes: readonly string[] = DEFAULT_UNIQUE_ATTRIBUTES,
  emptied: Set<Node> = new Set()
): SplitBeforeAction {
  return {
    action: 'split-before-child',
    ...splitAtChild(child, true, uniqueAttributes, emptied)
  };
}

/**
 * Split at the child and keep climbing, splitting each peer into the level
 * above until the ceiling (also split).
 *
 * `includeChild` sets the child's side at the bottom level: true moves it into
 * the peer (before), false keeps it (after).
 */
function recSplitAtChild(
  child: HTMLElement,
  isCeiling: (el: HTMLElement) => boolean,
  includeChild: boolean,
  uniqueAttributes: readonly string[]
): SplitAction[] {
  const emptied = new Set<Node>();
  const splitBottom = includeChild ? splitBeforeChild : splitAfterChild;
  let p = child.parentElement;
  let c = child;
  const results: SplitAction[] = [];
  while (p) {
    const split = c === child ? splitBottom : splitBeforeChild;
    const result = split(c, uniqueAttributes, emptied);
    results.push(result);
    if (isCeiling(p)) {
      break;
    }
    p = p.parentElement;
    c = result.peer;
  }
  return results;
}

export function recSplitAfterChild(
  child: HTMLElement,
  isCeiling: (el: HTMLElement) => boolean,
  uniqueAttributes: readonly string[] = DEFAULT_UNIQUE_ATTRIBUTES
): RecursiveSplitAfterAction {
  const splits = recSplitAtChild(child, isCeiling, false, uniqueAttributes);
  return {
    action: 'recursive-split-after-child',
    splits,
    bottomSplit: splits[0],
    topSplit: splits[splits.length - 1]
  };
}

export function recSplitBeforeChild(
  child: HTMLElement,
  isCeiling: (el: HTMLElement) => boolean,
  uniqueAttributes: readonly string[] = DEFAULT_UNIQUE_ATTRIBUTES
): RecursiveSplitBeforeAction {
  const splits = recSplitAtChild(child, isCeiling, true, uniqueAttributes);
  return {
    action: 'recursive-split-before-child',
    splits,
    bottomSplit: splits[0],
    topSplit: splits[splits.length - 1]
  };
}

/**
 * Reverse a single SPLIT_BY_TOKEN: fold `peer`'s children back into `parent`,
 * leaving a DELETE_MARKER at the boundary. The children cannot mark it
 * themselves: detokenization replaces TOKENs and merges adjacent text.
 */
function undoSplit(split: SplitAction): void {
  split.parent.append(split.boundary);
  while (split.peer.firstChild) {
    split.parent.append(split.peer.firstChild);
  }
  moveAttributes(split.peer, split.parent, split.movedAttributes);
  retainElementPosition(split.peer, split.marker);
}

/** Re-apply a single SPLIT_BY_TOKEN: move everything after the boundary back into `peer`. */
function redoSplit(split: SplitAction): void {
  if (split.boundary.parentNode !== split.parent) {
    throw new Error('redoSplit: no boundary in parent; undo has not run');
  }
  restoreRetainedElement(split.peer, split.marker);
  while (split.boundary.nextSibling) {
    split.peer.append(split.boundary.nextSibling);
  }
  split.boundary.remove();
  moveAttributes(split.parent, split.peer, split.movedAttributes);
}

/**
 * Undo a recursive SPLIT_BY_TOKEN. Folds each peer back into its parent,
 * top-down (reverse of how the splits were created) so nested peers collapse
 * correctly.
 */
export function undoRecSplit(result: RecursiveSplitBeforeAction | RecursiveSplitAfterAction): void {
  for (const split of [...result.splits].reverse()) {
    undoSplit(split);
  }
}

/** Redo a recursive SPLIT_BY_TOKEN, bottom-up, recreating each peer in turn. */
export function redoRecSplit(result: RecursiveSplitBeforeAction | RecursiveSplitAfterAction): void {
  for (const split of result.splits) {
    redoSplit(split);
  }
}
