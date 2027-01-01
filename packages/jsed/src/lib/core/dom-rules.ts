import { checkDocumentNodes, isDocumentTagAllowed } from '@oneput/safe-html';
import type { JsedDocument } from '../../types.js';
import { canHoldContent, isLeaf, PHRASING_CONTENT } from './dom-rules/html-content.js';
import { getAllowableReplacementTags } from './dom-rules/insert-rules.js';
import { getAuthoredChildNodes } from './sibling.js';
import { isTextNode } from './taxonomy.js';
import { checkAttributes, isInternalClass } from './attributes.js';

export { isLeaf } from './dom-rules/html-content.js';
export type { ElementInsertOption, ElementSpec } from './dom-rules/element-templates.js';
export {
  getAllowableAppendTags,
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

const TRANSPARENT_CONTAINERS = new Set(['a', 'ins', 'del']);

/** Collect authored content, looking through transparent wrappers like `<a>`. */
function authoredContentOf(el: Element): ChildNode[] {
  return getAuthoredChildNodes(el).flatMap((node) =>
    node instanceof Element && TRANSPARENT_CONTAINERS.has(node.localName)
      ? [node, ...authoredContentOf(node)]
      : [node]
  );
}

/**
 * Every other tag `el` can become: legal where it sits and able to hold what it
 * contains. Common blocks come first.
 */
export function getConversionCandidates(el: HTMLElement): string[] {
  const allowed = getAllowableReplacementTags(el);
  const content = authoredContentOf(el);
  const childTags = content
    .filter((node) => node instanceof Element)
    .map((child) => child.localName);
  // HTML inter-element whitespace is ASCII-only; &nbsp; is real text.
  const hasText = content.some(
    (node) => isTextNode(node) && !/^[\t\n\f\r ]*$/.test(node.textContent ?? '')
  );
  // HTML forbids an <a> inside another <a>.
  const nestsLink =
    (el.parentElement !== null && !!Element.prototype.closest.call(el.parentElement, 'a')) ||
    !!Element.prototype.querySelector.call(el, 'a');
  return [...new Set(['p', 'div', 'section', ...allowed])].filter(
    (tag) =>
      allowed.includes(tag) &&
      tag !== el.localName &&
      !isLeaf(tag) &&
      !(tag === 'a' && nestsLink) &&
      (!hasText || canHoldContent(tag)) &&
      childTags.every((childTag) => canHoldContent(tag, childTag)) &&
      canPreserveAttributesOn(el, tag)
  );
}

/** Whether `el`'s authored attributes pass the document policy on `tag`. */
function canPreserveAttributesOn(el: HTMLElement, tag: string): boolean {
  if (!isDocumentTagAllowed(tag)) return false;
  const ownerDocument = Object.getOwnPropertyDescriptor(Node.prototype, 'ownerDocument')!.get!;
  const attributes = Object.getOwnPropertyDescriptor(Element.prototype, 'attributes')!.get!;
  const probe = (ownerDocument.call(el) as Document).createElement(tag);
  for (const attr of attributes.call(el) as NamedNodeMap) {
    if (attr.name === 'class') {
      const kept = attr.value
        .split(/\s+/)
        .filter((token) => token && !isInternalClass(token))
        .join(' ');
      if (kept) Element.prototype.setAttribute.call(probe, 'class', kept);
      continue;
    }
    Element.prototype.setAttributeNode.call(probe, attr.cloneNode() as Attr);
  }
  return checkDocumentNodes(probe);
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
