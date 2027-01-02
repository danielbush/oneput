import { JSED_SELECTION_CLASS } from '../core/taxonomy.js';
import {
  isAnchor,
  isIgnorable,
  isInlineOpaque,
  isInlineOpaqueOrVoid,
  isOpaque,
  isToken
} from '../core/taxonomy.js';
import { findNextNode } from '../core/walk2.js';
import { canWrapNodeWith } from '../core/dom-rules.js';
import { getNextLineSibling, getPreviousLineSibling } from '../core/line.js';
import { createElementDeleteMarker } from './focusable/retention.js';
import {
  deleteElement,
  findHighestEmpty,
  redoDeleteElement,
  undoDeleteElement,
  type DeleteElement
} from './focusable/remove.js';
import {
  getSeparatorsBetween,
  redoRemoveSeparator,
  removeSeparator,
  undoRemoveSeparator,
  type RemoveSeparator
} from './space.js';
import { redoRemove, remove, undoRemove, type RemoveTokenAll } from '../ops/token.js';
import { normalize } from './normalize.js';
import {
  redoRemoveInlineOpaque,
  removeInlineOpaque,
  undoRemoveInlineOpaque,
  type RemoveInlineOpaque
} from './inlineOpaque.js';
import { NormalizationChanges } from './NormalizationChanges.js';

/**
 * Does `el` contain any SELECTION_WRAPPER? Used by the detokenizer's
 * keep-alive predicate so LINEs hosting an active selection are not
 * detokenized underneath CursorSelection's references.
 *
 * Lives here for now but may move if it grows a wider audience.
 */
export function containsSelection(el: HTMLElement): boolean {
  return el.querySelector(`.${JSED_SELECTION_CLASS}`) !== null;
}

/**
 * True when a SELECTION_WRAPPER holds only ANCHORs, ie nothing authored. Transient markers
 * (eg `jsed-deleted-space`) are IGNORABLE and do not count.
 */
export function isAnchorOnlyWrapper(wrapper: HTMLElement): boolean {
  return !Array.from(wrapper.children).some(
    (c) => (isToken(c) && !isAnchor(c)) || isInlineOpaqueOrVoid(c)
  );
}

/**
 * Can every authored part of a SELECTION get the same `attributes`? A
 * UNIQUE_ATTRIBUTE cannot go on more than one element.
 */
export function canShareAttributes(
  wrappers: readonly HTMLElement[],
  attributes: Readonly<Record<string, string>> | undefined,
  uniqueAttributes: readonly string[]
): boolean {
  if (wrappers.filter((wrapper) => !isAnchorOnlyWrapper(wrapper)).length <= 1) {
    return true;
  }
  const unique = new Set(uniqueAttributes.map((name) => name.toLowerCase()));
  return !Object.keys(attributes ?? {}).some((name) => unique.has(name.toLowerCase()));
}

/**
 * Can every authored part of a SELECTION take the wrapper? False when there is
 * nothing authored, so a wrap is all or nothing.
 */
export function canConvertWrappers(
  wrappers: readonly HTMLElement[],
  tagName: string,
  attributes: Readonly<Record<string, string>> | undefined,
  uniqueAttributes: readonly string[]
): boolean {
  const authored = wrappers.filter((wrapper) => !isAnchorOnlyWrapper(wrapper));
  return (
    authored.length > 0 &&
    canShareAttributes(wrappers, attributes, uniqueAttributes) &&
    authored.every((wrapper) => canWrapNodeWith(wrapper, tagName, attributes))
  );
}

export function removeSelectionWrapper(wrapper: HTMLElement): void {
  wrapper.replaceWith(...Array.from(wrapper.childNodes));
}

/**
 * Unwrap every SELECTION_WRAPPER in el, keeping the wrapped content in place.
 */
export function removeSelectionWrappers(el: HTMLElement): void {
  const wrappers = el.querySelectorAll<HTMLElement>(`.${JSED_SELECTION_CLASS}`);
  for (const wrapper of wrappers) {
    removeSelectionWrapper(wrapper);
  }
}

export type RemoveWrappers = {
  action: 'delete-selection';
  /** SEPARATORs between two selected nodes, which go with them. */
  innerSeparators: RemoveSeparator[];
  removedTokens: RemoveTokenAll[];
  removedInlineOpaques: RemoveInlineOpaque[];
  /** In forward order; an earlier one may end up inside a later one. */
  deletedElements: DeleteElement[];
  /** Normalization of the final post-delete shape, recorded once. */
  changes: NormalizationChanges;
  /** Connected things to find the previous/next LINE_SIBLING from. */
  firstMarker: HTMLElement | null;
  lastMarker: HTMLElement | null;
};

/** The `<br>`, `<img>` and INLINE_OPAQUE elements strictly between two SELECTION_WRAPPERs. */
function getOpaquesBetween(from: HTMLElement, to: HTMLElement): HTMLElement[] {
  const found: HTMLElement[] = [];
  findNextNode(from, {
    ceiling: from.getRootNode(),
    shouldDescend: (node) => node !== from && !isOpaque(node) && !isIgnorable(node),
    pre: (node) => {
      if (node === to) return node;
      const isBreakOrImage =
        node instanceof HTMLBRElement || (node instanceof HTMLImageElement && !isIgnorable(node));
      if (isBreakOrImage || isInlineOpaque(node)) {
        found.push(node as HTMLElement);
      }
    }
  });
  return found;
}

function pickRemovable(children: readonly Node[], between: readonly HTMLElement[]): HTMLElement[] {
  const inside = children.filter((child) => isToken(child) || isInlineOpaqueOrVoid(child));
  return [...(inside as HTMLElement[]), ...between];
}

/** What {@link removeWrappers} would delete from `wrappers`, ANCHORs included, in document order. */
export function getRemovalTargets(wrappers: readonly HTMLElement[]): HTMLElement[] {
  return wrappers.flatMap((wrapper, i) => {
    const next = wrappers[i + 1];
    return pickRemovable(
      Array.from(wrapper.childNodes),
      next ? getOpaquesBetween(wrapper, next) : []
    );
  });
}

/**
 * Remove the TOKENs, INLINE_OPAQUEs and void elements in `wrappers` and unwrap them. A `<br>`,
 * `<img>` or INLINE_OPAQUE between two wrappers goes too.
 *
 * Every temporary wrapper is gone before anything is removed or
 * normalized, so SEPARATOR cleanup sees both sides of the selection and recorded
 * ANCHOR positions never refer to a wrapper.
 */
export function removeWrappers(wrappers: HTMLElement[], ceiling?: HTMLElement): RemoveWrappers {
  const parents: HTMLElement[] = [];
  const wrapped: ChildNode[][] = [];
  const between: HTMLElement[][] = [];
  const betweenParents: HTMLElement[] = [];
  for (const [i, wrapper] of wrappers.entries()) {
    const parent = wrapper.parentElement;
    if (!parent) {
      throw new Error(`removeWrappers: wrapper parentElement does not exist`);
    }
    parents.push(parent);
    wrapped.push(Array.from(wrapper.childNodes));
    const nextWrapper = wrappers[i + 1];
    between.push(nextWrapper ? getOpaquesBetween(wrapper, nextWrapper) : []);
    betweenParents.push(...between[i].map((el) => el.parentElement!));
  }
  // Unwrap before classifying, as CSS can stop matching an OPAQUE inside a wrapper, and before
  // removing, so that removal sees the SEPARATORs on both sides of the selection.
  for (const wrapper of wrappers) {
    removeSelectionWrapper(wrapper);
  }
  const selected = wrapped.flatMap((children, i) => pickRemovable(children, between[i]));
  // Partition now: a removed TOKEN is IGNORABLE and no longer answers `isToken`.
  const tokens = selected.filter(isToken);
  const opaques = selected.filter(isInlineOpaqueOrVoid);
  // Normalization may drop a removed ANCHOR, so it cannot mark where the removal was.
  const authored = selected.filter((el) => !isAnchor(el));
  // Removal keeps one gap between its neighbours, so gaps inside the
  // selection go first or one of them is left behind.
  const innerSeparators = selected
    .slice(1)
    .flatMap((next, i) => getSeparatorsBetween(selected[i], next))
    .map(removeSeparator);
  // The outer whitespace is handled by each removal.
  const removedTokens = tokens.map((token) => remove(token, false));
  const removedInlineOpaques = opaques.map((opaque) => removeInlineOpaque(opaque, false));

  const deletedElements: DeleteElement[] = [];
  const isDeleted = (el: HTMLElement) => deletedElements.some((d) => d.element.contains(el));
  wrappers.forEach((wrapper, i) => {
    const parent = parents[i];
    if (isDeleted(parent)) {
      return;
    }
    // Delete should still work if the only thing left is an anchor...
    const highest = findHighestEmpty(parent, ceiling, wrapper);
    // ...but never the last LINE_SIBLING seat, or the CURSOR has nowhere to be.
    // Other selected parents will be given an ANCHOR when normalized, so they count.
    const seatRemains =
      highest &&
      ceiling &&
      (getPreviousLineSibling(highest, ceiling) ||
        getNextLineSibling(highest, ceiling) ||
        parents.some((other) => !highest.contains(other) && !isDeleted(other)));
    if (highest && seatRemains) {
      deletedElements.push(deleteElement(highest));
    }
  });

  // Normalize once, now that the DOM has its final shape.
  const toNormalize = new Set<HTMLElement>();
  for (const parent of [...parents, ...betweenParents]) {
    if (!isDeleted(parent)) {
      toNormalize.add(parent);
    }
  }
  for (const d of deletedElements) {
    const holder = d.marker.parentElement;
    if (holder && !isDeleted(holder)) {
      toNormalize.add(holder);
    }
  }
  const [first, ...rest] = toNormalize;
  const changes = first ? normalize(first, ...rest) : new NormalizationChanges();

  // A removed TOKEN stays where it was; other removed elements leave a DELETE_MARKER.
  const leftBehind = (el: HTMLElement) =>
    removedInlineOpaques.find((op) => op.deleted.element === el)?.deleted.marker ?? el;
  // Follow the chain: a later deletion may swallow an earlier one's marker.
  const markerFor = (from: HTMLElement) => {
    let marker = from;
    for (const d of deletedElements) {
      if (d.element.contains(marker)) {
        marker = d.marker;
      }
    }
    return marker;
  };

  // With nothing authored removed, all there is to go on is the wrappers' parents.
  const firstEndpoint = authored.length ? leftBehind(authored[0]) : parents[0];
  const lastEndpoint = authored.length
    ? leftBehind(authored[authored.length - 1])
    : parents[parents.length - 1];

  return {
    action: 'delete-selection',
    innerSeparators,
    removedTokens,
    removedInlineOpaques,
    deletedElements,
    changes,
    firstMarker: firstEndpoint ? markerFor(firstEndpoint) : null,
    lastMarker: lastEndpoint ? markerFor(lastEndpoint) : null
  };
}

/**
 * Replays only; never derives. Reverse of the forward order: normalize, delete,
 * remove tokens.
 */
export function undoRemoveWrappers(op: RemoveWrappers) {
  op.changes.undo();
  restoreRemoved(op);
}

/** Take back a removal that will not be recorded in history. */
export function revertRemoveWrappers(op: RemoveWrappers) {
  op.changes.revert();
  restoreRemoved(op);
}

function restoreRemoved(op: RemoveWrappers) {
  for (const d of [...op.deletedElements].reverse()) {
    undoDeleteElement(d);
  }
  for (const removed of [...op.removedInlineOpaques].reverse()) {
    undoRemoveInlineOpaque(removed);
  }
  for (const tok of [...op.removedTokens].reverse()) {
    undoRemove(tok);
  }
  for (const separator of [...op.innerSeparators].reverse()) {
    undoRemoveSeparator(separator);
  }
}

export function redoRemoveWrappers(op: RemoveWrappers) {
  for (const separator of op.innerSeparators) {
    redoRemoveSeparator(separator);
  }
  for (const tok of op.removedTokens) {
    redoRemove(tok);
  }
  for (const removed of op.removedInlineOpaques) {
    redoRemoveInlineOpaque(removed);
  }
  for (const d of op.deletedElements) {
    redoDeleteElement(d);
  }
  op.changes.redo();
}

export type ConvertWrapper = {
  action: 'convert-wrapper';
  tagName: string;
  container: HTMLElement;
  childNodes: ChildNode[];
  /** Holds the container's slot while undone. See {@link undoConvertWrapper}. */
  marker?: HTMLElement;
};

/**
 * Convert selection WRAPPER into a FOCUSABLE. No-op when the tag cannot wrap its
 * content — see {@link canWrapNodeWith}.
 */
export function convertWrapper(
  wrapper: HTMLElement,
  tagName: string,
  attributes?: Readonly<Record<string, string>>
): ConvertWrapper | void {
  if (!wrapper.parentElement || !canWrapNodeWith(wrapper, tagName, attributes)) {
    return;
  }

  const childNodes = Array.from(wrapper.childNodes);
  const container = wrapper.ownerDocument.createElement(tagName);
  for (const [name, value] of Object.entries(attributes ?? {})) {
    container.setAttribute(name, value);
  }
  wrapper.before(container);
  container.append(...childNodes);
  wrapper.remove();
  return {
    action: 'convert-wrapper',
    tagName,
    container,
    childNodes
  };
}

/**
 * Lift the children back out and detach the container, leaving a marker to hold
 * the slot — the same technique as {@link deleteElement}. Without it the
 * container's position would survive only as `childNodes[0]`, which is nothing
 * at all when the WRAPPER was empty.
 */
export function undoConvertWrapper(op: ConvertWrapper) {
  const childNodes = Array.from(op.container.childNodes);
  const marker = createElementDeleteMarker();
  op.container.before(marker);
  marker.after(...childNodes);
  op.container.remove();
  // We'll keep the list of childNodes up to date.
  op.childNodes = childNodes;
  op.marker = marker;
}

export function redoConvertWrapper(op: ConvertWrapper) {
  const marker = op.marker;
  if (!marker) {
    throw new Error('redoConvertWrapper: no marker; undoConvertWrapper has not run');
  }
  // Re-collect from the DOM rather than trusting op.childNodes: while undone the
  // children sit bare in the parent and may have been split or merged.
  const childNodes: Node[] = [];
  let n = marker.nextSibling;
  for (let i = 0; i < op.childNodes.length && n; i++) {
    childNodes.push(n);
    n = n.nextSibling;
  }
  marker.before(op.container);
  op.container.append(...childNodes);
  marker.remove();
  op.marker = undefined;
}
