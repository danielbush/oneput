import { sanitiseDocumentNodes } from '@oneput/safe-html';
/**
 * Place caller-supplied elements relative to a target — the destination half of
 * cut/copy/paste. Remove active content before insertion without parsing.
 *
 * Each op has a `pasteCopy*` twin that clones first, so the same source can be
 * pasted repeatedly. Apart from refusing to paste within a void element, these
 * don't consult DOM_RULES; the caller decides what is legal to paste where.
 *
 * `copyEmptyNext`/`copyEmptyPrevious` are the "new empty one like this" case:
 * clone the target's shell without its content, and ANCHOR it so it is
 * immediately editable.
 */
import { canCreateWithAnchor, isLeaf } from '../../core/dom-rules.js';
import { isInlineFlow } from '../../core/taxonomy.js';
import { DEFAULT_UNIQUE_ATTRIBUTES } from '../../core/uniqueAttributes.js';
import { anchorize } from '../anchor.js';
import { stripAttributes } from '../attributes.js';
import { removeFocus } from '../focus.js';
import { removeMarchingAnts } from '../marchingAnts.js';
import { cloneShell } from './cloneShell.js';

/** Deep-clone an element for pasting as a new copy, without the named attributes or marching ants. */
export function cloneElement(element: HTMLElement, strip: readonly string[]): HTMLElement {
  // Called through the prototype because a <form>'s named controls can shadow it.
  const copy = Node.prototype.cloneNode.call(element, true) as HTMLElement;
  stripAttributes(copy, strip);
  removeMarchingAnts(copy);
  return copy;
}

export function pasteBefore(pasted: HTMLElement, before: HTMLElement): HTMLElement | null {
  if (!sanitiseDocumentNodes(pasted)) return null;
  return before.insertAdjacentElement('beforebegin', pasted) as HTMLElement | null;
}

export function pasteCopyBefore(
  pasted: HTMLElement,
  before: HTMLElement,
  uniqueAttributes: readonly string[] = DEFAULT_UNIQUE_ATTRIBUTES
): HTMLElement | null {
  const copy = cloneElement(pasted, uniqueAttributes);
  if (!sanitiseDocumentNodes(copy)) return null;
  return before.insertAdjacentElement('beforebegin', copy) as HTMLElement | null;
}

export function pasteAfter(pasted: HTMLElement, after: HTMLElement): HTMLElement | null {
  if (!sanitiseDocumentNodes(pasted)) return null;
  return after.insertAdjacentElement('afterend', pasted) as HTMLElement | null;
}

export function pasteCopyAfter(
  pasted: HTMLElement,
  after: HTMLElement,
  uniqueAttributes: readonly string[] = DEFAULT_UNIQUE_ATTRIBUTES
): HTMLElement | null {
  const copy = cloneElement(pasted, uniqueAttributes);
  if (!sanitiseDocumentNodes(copy)) return null;
  return after.insertAdjacentElement('afterend', copy) as HTMLElement | null;
}

export function pasteWithin(pasted: HTMLElement, within: HTMLElement): HTMLElement | null {
  // A void element's children are dropped on serialization.
  if (isLeaf(within.localName) || !sanitiseDocumentNodes(pasted)) return null;
  return within.insertAdjacentElement('beforeend', pasted) as HTMLElement | null;
}

export function pasteCopyWithin(
  pasted: HTMLElement,
  within: HTMLElement,
  uniqueAttributes: readonly string[] = DEFAULT_UNIQUE_ATTRIBUTES
): HTMLElement | null {
  if (isLeaf(within.localName)) return null;
  const copy = cloneElement(pasted, uniqueAttributes);
  if (!sanitiseDocumentNodes(copy)) return null;
  return within.insertAdjacentElement('beforeend', copy) as HTMLElement | null;
}

export function copyEmptyNext(
  target: HTMLElement,
  uniqueAttributes: readonly string[] = DEFAULT_UNIQUE_ATTRIBUTES
): HTMLElement | null {
  if (isInlineFlow(target)) {
    // Use cursor ops eg wrap text in em; copying empty after would be weird
    return null;
  }
  const empty = cloneShell(target, uniqueAttributes);
  if (!sanitiseDocumentNodes(empty)) return null;
  removeFocus(empty);
  target.insertAdjacentElement('afterend', empty);
  if (canCreateWithAnchor(empty.tagName)) {
    anchorize(empty);
  }
  return empty;
}

export function copyEmptyPrevious(
  target: HTMLElement,
  uniqueAttributes: readonly string[] = DEFAULT_UNIQUE_ATTRIBUTES
): HTMLElement | null {
  if (isInlineFlow(target)) {
    // Use cursor ops eg wrap text in em; copying empty after would be weird
    return null;
  }
  const empty = cloneShell(target, uniqueAttributes);
  if (!sanitiseDocumentNodes(empty)) return null;
  removeFocus(empty);
  target.insertAdjacentElement('beforebegin', empty);
  if (canCreateWithAnchor(empty.tagName)) {
    anchorize(empty);
  }
  return empty;
}
