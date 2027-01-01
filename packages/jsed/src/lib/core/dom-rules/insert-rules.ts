import { getAuthoredChildNodes, getElementChildren } from '../sibling.js';
import { FLOW_CONTENT, getAllowableChildTags, PHRASING_CONTENT } from './html-content.js';
import { getElementInsertOptionsForTags, type ElementInsertOption } from './element-templates.js';

/**
 * Return the contextless sibling tags for `tagName`.
 *
 * These are the generic symmetric before/after rules. Live DOM rules that
 * depend on a specific insertion slot, such as table section ordering, are
 * applied by `getAllowableInsertBeforeTags` / `getAllowableInsertAfterTags`.
 *
 * Examples:
 * - `tr` returns `['tr']`; a row can sit beside another row inside `thead`,
 *   `tbody`, `tfoot`, or directly under `table`.
 * - `td` returns `['td']`; a cell can sit beside another cell inside a row.
 * - `tbody` returns `[]` here; table section siblings like `thead`/`tbody`/
 *   `tfoot` require live table-child ordering and are handled by the public
 *   insert-before/after functions.
 */
function getAllowableSiblings(tagName: string): string[] {
  const normTagName = tagName.toLowerCase();
  if (['li', 'tr', 'td'].includes(normTagName)) return [normTagName];
  if (PHRASING_CONTENT.includes(normTagName)) {
    return PHRASING_CONTENT;
  }
  if (FLOW_CONTENT.includes(normTagName)) {
    return FLOW_CONTENT;
  }
  return [];
}

type InsertDirection = 'before' | 'after';
type TableChildGroup = 'caption' | 'colgroup' | 'head' | 'body' | 'foot';

const TABLE_CHILD_GROUP_ORDER: TableChildGroup[] = ['caption', 'colgroup', 'head', 'body', 'foot'];

function getTableChildGroup(tagName: string): TableChildGroup | null {
  switch (tagName.toLowerCase()) {
    case 'caption':
      return 'caption';
    case 'colgroup':
      return 'colgroup';
    case 'thead':
      return 'head';
    case 'tbody':
    case 'tr':
      return 'body';
    case 'tfoot':
      return 'foot';
    default:
      return null;
  }
}

function isValidTableChildSequence(tagNames: string[]): boolean {
  let previousGroupIndex = -1;
  let captionCount = 0;
  let theadCount = 0;
  let tfootCount = 0;

  for (const tagName of tagNames) {
    const normalized = tagName.toLowerCase();
    const group = getTableChildGroup(normalized);
    if (!group) {
      return false;
    }
    const groupIndex = TABLE_CHILD_GROUP_ORDER.indexOf(group);
    if (groupIndex < previousGroupIndex) {
      return false;
    }
    previousGroupIndex = groupIndex;
    if (normalized === 'caption') {
      captionCount++;
    }
    if (normalized === 'thead') {
      theadCount++;
    }
    if (normalized === 'tfoot') {
      tfootCount++;
    }
  }

  const tags = tagNames.map((tagName) => tagName.toLowerCase());
  const mixesRowsAndBodies = tags.includes('tr') && tags.includes('tbody');

  return captionCount <= 1 && theadCount <= 1 && tfootCount <= 1 && !mixesRowsAndBodies;
}

/**
 * Return table child tags that can be inserted before/after a live table child.
 *
 * @param target Existing child of a `<table>` that defines the insertion slot.
 * @param direction Whether the candidate would be inserted before or after `target`.
 */
function getAllowableTableChildInsertTags(
  target: HTMLElement,
  direction: InsertDirection
): string[] {
  if (target.parentElement?.tagName.toLowerCase() !== 'table') {
    return [];
  }

  const children = getElementChildren(target.parentElement);
  const targetIndex = children.indexOf(target);

  // A live table child should appear in parent.children. If it does not, the
  // insertion slot is inconsistent, so assume no allowable tags.
  if (targetIndex < 0) {
    return [];
  }

  // Simulate inserting the candidate into this slot; keep it only if the
  // resulting table child order is still valid.
  const insertionIndex = direction === 'before' ? targetIndex : targetIndex + 1;
  const existingTags = children.map((child) => child.tagName.toLowerCase());
  return getAllowableChildTags('table').filter((candidate) => {
    const candidateTags = [...existingTags];
    candidateTags.splice(insertionIndex, 0, candidate);
    return isValidTableChildSequence(candidateTags);
  });
}

const getTagName = Object.getOwnPropertyDescriptor(Element.prototype, 'tagName')!.get!;

/** Drop `a` from `tags` when `container` is or sits inside a link: HTML forbids nesting them. */
function withoutNestedLink(tags: string[], container: Element): string[] {
  return Element.prototype.closest.call(container, 'a') ? tags.filter((tag) => tag !== 'a') : tags;
}

/** Return the tags `target` can be replaced with in its slot, its own included. */
export function getAllowableReplacementTags(target: HTMLElement): string[] {
  const parent = target.parentElement;
  if (!parent) {
    return [];
  }
  const parentTag = (getTagName.call(parent) as string).toLowerCase();
  const allowed = getAllowableChildTags(parentTag);
  if (parentTag !== 'table') {
    return allowed;
  }
  const children = getElementChildren(parent);
  return allowed.filter((candidate) =>
    isValidTableChildSequence(
      children.map((child) => (child === target ? candidate : (getTagName.call(child) as string)))
    )
  );
}

export function getAllowableInsertBeforeTags(target: HTMLElement): string[] {
  if (!target.parentElement) {
    return [];
  }
  if (target.parentElement.tagName.toLowerCase() === 'table') {
    return getAllowableTableChildInsertTags(target, 'before');
  }
  return withoutNestedLink(getAllowableSiblings(target.tagName), target.parentElement);
}

export function getAllowableInsertAfterTags(target: HTMLElement): string[] {
  if (!target.parentElement) {
    return [];
  }
  if (target.parentElement.tagName.toLowerCase() === 'table') {
    return getAllowableTableChildInsertTags(target, 'after');
  }
  return withoutNestedLink(getAllowableSiblings(target.tagName), target.parentElement);
}

export function getAllowableInsertBeforeOptions(target: HTMLElement): ElementInsertOption[] {
  if (!target.parentElement) {
    return [];
  }
  return getElementInsertOptionsForTags(
    getAllowableInsertBeforeTags(target),
    'insertInside',
    target.parentElement.tagName
  );
}

export function getAllowableInsertAfterOptions(target: HTMLElement): ElementInsertOption[] {
  if (!target.parentElement) {
    return [];
  }
  return getElementInsertOptionsForTags(
    getAllowableInsertAfterTags(target),
    'insertInside',
    target.parentElement.tagName
  );
}

/** Return the tags that can be appended as the last child of `parent`. */
export function getAllowableAppendTags(parent: Element): string[] {
  const parentTag = (getTagName.call(parent) as string).toLowerCase();
  const allowed = getAllowableChildTags(parentTag);
  if (parentTag !== 'table') {
    return withoutNestedLink(allowed, parent);
  }
  const existingTags = getAuthoredChildNodes(parent)
    .filter((node) => node instanceof Element)
    .map((child) => child.localName);
  return allowed.filter((candidate) => isValidTableChildSequence([...existingTags, candidate]));
}

export function getAllowableChildOptions(parent: Element): ElementInsertOption[] {
  return getElementInsertOptionsForTags(
    getAllowableAppendTags(parent),
    'appendInside',
    getTagName.call(parent) as string
  );
}
