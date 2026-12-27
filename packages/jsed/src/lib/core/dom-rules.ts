import type { JsedDocument } from '../../types.js';
import { PHRASING_CONTENT } from './dom-rules/html-content.js';
import { checkAttributes } from './checkAttributes.js';

export { getAllowableChildTags } from './dom-rules/html-content.js';
export type { ElementInsertOption, ElementSpec } from './dom-rules/element-templates.js';
export {
  getAllowableChildOptions,
  getAllowableInsertAfterTags,
  getAllowableInsertAfterOptions,
  getAllowableInsertBeforeTags,
  getAllowableInsertBeforeOptions
} from './dom-rules/insert-rules.js';

/**
 * Return true if newly created tagName should have an ANCHOR.
 */
export function canCreateWithAnchor(tagName: string): boolean {
  tagName = tagName.toLowerCase();
  if (PHRASING_CONTENT.includes(tagName)) {
    return true;
  }
  if (['p', 'li', 'td', 'th', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'].includes(tagName)) {
    return true;
  }
  return false;
}

export function canDelete(el: HTMLElement, doc: JsedDocument): boolean {
  if (el === doc.root) {
    return false;
  }
  if (el === doc.document.body) {
    return false;
  }
  if (el.contains(doc.document.body)) {
    return false;
  }
  return true;
}

export function getConversionCandidates(_el: HTMLElement): string[] {
  return ['p', 'div', 'section'];
}

/**
 * Every tag the CURSOR or a SELECTION can be wrapped with. The menu offers
 * these; {@link canWrapNodeWith} decides for a particular target.
 */
export function getWrapCandidates(): string[] {
  return [...PHRASING_CONTENT];
}

/**
 * Is `tagName`, with any `attributes`, a legal wrapper for `node`, a
 * LINE_SIBLING or SELECTION_WRAPPER?
 *
 * Any inline tag is legal in their phrasing context, except that HTML forbids
 * an `<a>` inside another `<a>`. Attributes must pass the document policy.
 */
export function canWrapNodeWith(
  node: Element,
  tagName: string,
  attributes?: Readonly<Record<string, string>>
): boolean {
  const tag = tagName.toLowerCase();
  if (tag === 'a' && (node.closest('a') || node.querySelector('a'))) {
    return false;
  }
  return (
    PHRASING_CONTENT.includes(tag) &&
    checkAttributes(node.ownerDocument.createElement(tag), attributes)
  );
}
