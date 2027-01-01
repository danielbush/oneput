// https://developer.mozilla.org/en-US/docs/Web/HTML/Content_categories
export const LEAF = ['br', 'hr', 'img'];

// https://html.spec.whatwg.org/multipage/syntax.html#void-elements
const VOID_ELEMENTS = new Set([
  ...['area', 'base', 'br', 'col', 'embed', 'hr', 'img'],
  ...['input', 'link', 'meta', 'source', 'track', 'wbr']
]);

export const PHRASING_CONTENT = [
  'b',
  'i',
  'em',
  'strong',
  'code',
  'span',
  'sub',
  'sup',
  'dfn',
  'abbr',
  's',
  'a',
  'cite'
];

// Phrasing elements that are not offered as wrappers.
const OTHER_PHRASING_CONTENT = [
  ...['area', 'audio', 'bdi', 'bdo', 'br', 'button', 'canvas', 'data', 'datalist', 'del'],
  ...['embed', 'iframe', 'img', 'input', 'ins', 'kbd', 'label', 'link', 'map', 'mark', 'math'],
  ...['meter', 'meta', 'noscript', 'object', 'output', 'picture', 'progress', 'q', 'ruby'],
  ...['samp', 'script', 'select', 'slot', 'small', 'svg', 'template', 'textarea', 'time'],
  ...['u', 'var', 'video', 'wbr']
];

export const FLOW_CONTENT = [
  'div',
  'p',
  'blockquote',
  'pre',
  //
  'section',
  'article',
  'aside',
  'nav',
  //
  'header',
  'footer',
  //
  'hgroup',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  //
  'ul',
  'ol',
  //
  'table'
];

const ALLOWED_CHILD_TAGS: { [tagName: string]: string[] } = {
  div: [...FLOW_CONTENT, ...PHRASING_CONTENT],
  p: [...PHRASING_CONTENT],
  blockquote: [...PHRASING_CONTENT],
  pre: ['code'],
  //
  body: [...FLOW_CONTENT],
  main: [...FLOW_CONTENT],
  //
  section: [...FLOW_CONTENT, ...PHRASING_CONTENT],
  article: [...FLOW_CONTENT, ...PHRASING_CONTENT],
  aside: [...FLOW_CONTENT, ...PHRASING_CONTENT],
  nav: [...FLOW_CONTENT, ...PHRASING_CONTENT],
  //
  header: [...FLOW_CONTENT],
  footer: [...FLOW_CONTENT],
  //
  hgroup: [...FLOW_CONTENT, ...PHRASING_CONTENT],
  h1: [...PHRASING_CONTENT],
  h2: [...PHRASING_CONTENT],
  h3: [...PHRASING_CONTENT],
  h4: [...PHRASING_CONTENT],
  h5: [...PHRASING_CONTENT],
  h6: [...PHRASING_CONTENT],
  //
  ul: ['li'],
  ol: ['li'],
  li: [...FLOW_CONTENT, ...PHRASING_CONTENT],
  //
  table: ['thead', 'tbody', 'tfoot', 'tr'],
  thead: ['tr'],
  tbody: ['tr'],
  tfoot: ['tr'],
  tr: ['th', 'td'],
  th: [...PHRASING_CONTENT],
  td: [...PHRASING_CONTENT, ...FLOW_CONTENT]
};

/** Can `tagName` never have children: an HTML void element. */
export function isLeaf(tagName: string): boolean {
  return VOID_ELEMENTS.has(tagName.toLowerCase());
}

const LISTED_TAGS = [
  ...FLOW_CONTENT,
  ...PHRASING_CONTENT,
  ...['li', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td']
];

/**
 * Can `parentTag` hold existing content: an element with `childTag`, or text if
 * omitted? Unlisted elements need flow content unless they are phrasing.
 */
export function canHoldContent(parentTag: string, childTag?: string): boolean {
  const allowed = getAllowableChildTags(parentTag);
  if (childTag && LISTED_TAGS.includes(childTag)) {
    return allowed.includes(childTag);
  }
  const isPhrasing = !childTag || OTHER_PHRASING_CONTENT.includes(childTag);
  return allowed.includes(isPhrasing ? 'span' : 'div');
}

/**
 * Return contextless child tags that can be inserted.
 *
 * eg Doesn't take into account if table already has a thead.
 */
export function getAllowableChildTags(tagName: string): string[] {
  const parentTag = tagName.toLowerCase();
  if (isLeaf(tagName)) {
    return [];
  }
  if (PHRASING_CONTENT.includes(parentTag)) {
    return [...PHRASING_CONTENT, ...LEAF];
  }
  if (parentTag in ALLOWED_CHILD_TAGS) {
    return ALLOWED_CHILD_TAGS[parentTag];
  }
  return [];
}
