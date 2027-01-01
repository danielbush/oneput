import { describe, expect, test } from 'vitest';
import { makeRawRoot } from '../../../test/util.js';
import {
  canWrapNodeWith,
  conformInlinePaste,
  getAllowableAppendTags,
  getAllowableChildOptions,
  getAllowableInsertAfterTags,
  getAllowableInsertAfterOptions,
  getAllowableInsertBeforeTags,
  getAllowableInsertBeforeOptions,
  getConversionCandidates,
  isLeaf
} from '../dom-rules';

function ids(items: Array<{ id: string }>): string[] {
  return items.map((item) => item.id);
}

function childIn(parentTagName: string, childTagName: string): HTMLElement {
  const parent = document.createElement(parentTagName);
  const child = document.createElement(childTagName);
  parent.appendChild(child);
  return child;
}

function tableChild(...tagNames: string[]): HTMLElement {
  const table = document.createElement('table');
  const children = tagNames.map((tagName) => document.createElement(tagName));
  for (const child of children) {
    table.appendChild(child);
  }
  return children[Math.floor(children.length / 2)];
}

describe('element insert options', () => {
  test('thead appends heading rows', () => {
    expect(ids(getAllowableChildOptions(document.createElement('thead')))).toEqual(['tr-heading']);
  });

  test('tbody appends cell rows', () => {
    expect(ids(getAllowableChildOptions(document.createElement('tbody')))).toEqual(['tr-cell']);
  });

  test('tfoot appends cell rows', () => {
    expect(ids(getAllowableChildOptions(document.createElement('tfoot')))).toEqual(['tr-cell']);
  });

  test('phrasing parent append includes bare leaf options', () => {
    expect(ids(getAllowableChildOptions(document.createElement('span')))).toContain('br');
  });

  test('tr sibling inside thead uses heading rows', () => {
    expect(ids(getAllowableInsertAfterOptions(childIn('thead', 'tr')))).toEqual(['tr-heading']);
  });

  test('tr sibling inside tbody uses cell rows', () => {
    expect(ids(getAllowableInsertAfterOptions(childIn('tbody', 'tr')))).toEqual(['tr-cell']);
  });

  test('detached target has no sibling options', () => {
    expect(ids(getAllowableInsertAfterOptions(document.createElement('tr')))).toEqual([]);
  });

  test('tbody can insert table footer after it', () => {
    const tbody = tableChild('tbody');

    expect(getAllowableInsertAfterTags(tbody)).toEqual(['tbody', 'tfoot']);
    expect(ids(getAllowableInsertAfterOptions(tbody))).toContain('tfoot');
  });

  test('ignorable table child is skipped', () => {
    // arrange
    const tbody = tableChild('tbody');
    tbody.after(document.createElement('template'));

    // act & assert
    expect(getAllowableInsertAfterTags(tbody)).toEqual(['tbody', 'tfoot']);
  });

  test('tbody can insert table header before it when missing', () => {
    const tbody = tableChild('tbody');

    expect(getAllowableInsertBeforeTags(tbody)).toEqual(['thead', 'tbody']);
  });

  test('tbody does not offer duplicate table header or footer', () => {
    const tbody = tableChild('thead', 'tbody', 'tfoot');

    expect(getAllowableInsertBeforeTags(tbody)).toEqual(['tbody']);
    expect(getAllowableInsertAfterTags(tbody)).toEqual(['tbody']);
  });
});

describe('getAllowableAppendTags: table', () => {
  test.each([
    ['empty', [], ['thead', 'tbody', 'tfoot', 'tr']],
    ['thead', ['thead'], ['tbody', 'tfoot', 'tr']],
    ['tbody', ['tbody'], ['tbody', 'tfoot']],
    ['tr', ['tr'], ['tfoot', 'tr']],
    ['tfoot', ['tfoot'], []]
  ])('%s', (_case, childTags, expected) => {
    // arrange
    const table = document.createElement('table');
    table.append(...childTags.map((tag) => document.createElement(tag)));

    // act
    const result = getAllowableAppendTags(table);

    // assert
    expect(result).toEqual(expected);
  });

  test('anchor and ignorable skipped', () => {
    // arrange
    const table = document.createElement('table');
    const anchor = document.createElement('span');
    anchor.className = 'jsed-anchor-token';
    table.append(document.createElement('tbody'), anchor, document.createElement('template'));

    // act
    const result = getAllowableAppendTags(table);

    // assert
    expect(result).toEqual(['tbody', 'tfoot']);
  });
});

describe('nested link', () => {
  test.each([
    ['in link', ['p', 'a', 'em'], false],
    ['deep in link', ['p', 'a', 'strong', 'em'], false],
    ['outside link', ['p', 'em'], true]
  ])('%s', (_case, path, allowed) => {
    // arrange
    let el: HTMLElement = document.createElement('div');
    for (const name of path) {
      el = el.appendChild(document.createElement(name));
    }

    // act
    const results = [
      getAllowableInsertBeforeTags(el),
      getAllowableInsertAfterTags(el),
      getAllowableAppendTags(el),
      ids(getAllowableInsertBeforeOptions(el)),
      ids(getAllowableInsertAfterOptions(el)),
      ids(getAllowableChildOptions(el))
    ];

    // assert
    expect(results.map((tags) => tags.includes('a'))).toEqual(Array(6).fill(allowed));
  });

  test('append into link', () => {
    // arrange
    const link = document.createElement('a');

    // act
    const result = getAllowableAppendTags(link);

    // assert
    expect(result).not.toContain('a');
  });

  test('beside link', () => {
    // arrange
    const link = childIn('p', 'a');

    // act
    const result = getAllowableInsertAfterTags(link);

    // assert
    expect(result).toContain('a');
  });

  test('shadowed closest', () => {
    // arrange
    const form = childIn('a', 'form');
    Object.defineProperty(form, 'closest', { value: document.createElement('input') });

    // act
    const result = getAllowableAppendTags(form);

    // assert
    expect(result).not.toContain('a');
  });
});

describe('canWrapNodeWith', () => {
  test.each([
    ['plain', ['span'], 'a', true],
    ['inside link', ['a', 'span'], 'a', false],
    ['deep inside link', ['a', 'em', 'span'], 'A', false],
    ['is link', ['a'], 'a', false],
    ['contains link', ['span', 'a'], 'a', false],
    ['inside link, other tag', ['a', 'span'], 'em', true],
    ['block tag', ['span'], 'div', false]
  ])('%s', (_case, path, tagName, expected) => {
    // arrange
    const parent = document.createElement('p');
    let innermost: HTMLElement = parent;
    for (const name of path) {
      innermost = innermost.appendChild(document.createElement(name));
    }
    const node = parent.querySelector('span') ?? parent.querySelector('a')!;

    // act
    const result = canWrapNodeWith(node, tagName);

    // assert
    expect(result).toBe(expected);
  });
});

describe('canWrapNodeWith attributes', () => {
  test.each([
    ['data', { 'data-ref': 'u1' }, true],
    ['safe url', { href: '#x' }, true],
    ['handler', { onclick: 'x()' }, false],
    ['script url', { href: 'javascript:x()' }, false],
    ['bad name', { 'a b': 'x' }, false]
  ])('%s', (_case, attributes, expected) => {
    // arrange
    const node = document.createElement('span');

    // act
    const result = canWrapNodeWith(node, 'a', attributes);

    // assert
    expect(result).toBe(expected);
  });
});

describe('conformInlinePaste', () => {
  test('inline div into p', () => {
    // arrange
    const parent = makeRawRoot('<p></p>').querySelector('p')!;
    const run = makeRawRoot('<div style="display:inline">X</div>');

    // act
    const conformed = conformInlinePaste(run, parent);

    // assert
    expect(conformed).toBe(false);
  });
});

describe('getConversionCandidates', () => {
  function target(html: string): HTMLElement {
    return makeRawRoot(html).querySelector<HTMLElement>('[data-t]')!;
  }

  test.each([
    ['block', '<p data-t>a</p>', ['div', 'section', 'h2', 'span'], ['p', 'ul', 'table', 'br']],
    ['implicit line', '<span data-t class="jsed-implicit-line">a</span>', ['p', 'h1'], ['span']],
    ['inline', '<p><em data-t>a</em></p>', ['strong', 'code'], ['em', 'p', 'div', 'br', 'img']],
    ['block child', '<div data-t><p>a</p></div>', ['section'], ['p', 'h1', 'span']],
    ['unlisted child', '<div data-t>a<br><kbd>b</kbd></div>', ['p', 'h1'], ['ul']],
    ['void block child', '<div data-t><hr></div>', ['section'], ['p', 'h1', 'span']],
    ['anchor only', '<p data-t><span class="jsed-anchor-token"></span></p>', ['pre'], []],
    [
      'selection wrapper',
      '<p data-t><span class="jsed-selection"><code>a</code></span></p>',
      ['pre'],
      []
    ],
    ['list', '<ul data-t><li>a</li></ul>', ['ol'], ['p', 'div']],
    ['cell', '<table><tbody><tr><td data-t>a</td></tr></tbody></table>', ['th'], ['p']],
    ['contains link', '<p><span data-t><a href="#x">a</a></span></p>', ['em'], ['a']],
    ['inside link', '<p><a href="#x"><em data-t>a</em></a></p>', ['strong'], ['a']]
  ])('%s', (_case, html, included, excluded) => {
    // arrange
    const el = target(html);

    // act
    const result = getConversionCandidates(el);

    // assert
    expect(result).toEqual(expect.arrayContaining(included));
    expect(result.filter((tag) => excluded.includes(tag))).toEqual([]);
  });

  test('common blocks first', () => {
    // arrange
    const el = target('<span data-t>a</span>');

    // act
    const result = getConversionCandidates(el);

    // assert
    expect(result.slice(0, 3)).toEqual(['p', 'div', 'section']);
  });

  test.each([
    ['li', '<ul><li data-t>a</li></ul>'],
    ['detached', '']
  ])('none: %s', (_case, html) => {
    // arrange
    const el = html ? target(html) : document.createElement('p');

    // act
    const result = getConversionCandidates(el);

    // assert
    expect(result).toEqual([]);
  });

  test.each([
    ['tbody beside tbody', 'tbody', 'tr'],
    ['tr beside tr', 'tr', 'tbody']
  ])('table: %s', (_case, rowTag, excluded) => {
    // arrange — build direct children so HTML parsing doesn't inject an implicit <tbody>.
    const table = document.createElement('table');
    const first = document.createElement(rowTag);
    const second = document.createElement(rowTag);
    table.append(first, second);

    // act
    const result = getConversionCandidates(first);

    // assert
    expect(result).not.toContain(excluded);
  });

  test('refused attributes: <img src="data:..."> offers no conversions', () => {
    // arrange
    const el = target('<p><img data-t src="data:image/png;base64,AAAA"></p>');

    // act
    const result = getConversionCandidates(el);

    // assert
    expect(result).toEqual([]);
  });

  test('shadowed closest and tagName on parent form', () => {
    // arrange
    const form = target('<form data-t><p>text</p></form>');
    Object.defineProperty(form, 'closest', { value: document.createElement('input') });
    Object.defineProperty(form, 'tagName', { value: document.createElement('input') });
    const p = form.querySelector<HTMLElement>('p')!;

    // act
    const result = getConversionCandidates(p);

    // assert
    expect(result).toEqual([]);
  });

  test('nbsp counts as real text', () => {
    // arrange
    const el = target('<p data-t>&nbsp;</p>');

    // act
    const result = getConversionCandidates(el);

    // assert
    expect(result).not.toContain('ul');
    expect(result).not.toContain('table');
  });

  test('transparent link with block child excludes phrasing parents', () => {
    // arrange
    const el = target('<div data-t><a href="#"><div>x</div></a></div>');

    // act
    const result = getConversionCandidates(el);

    // assert
    expect(result).not.toContain('p');
    expect(result).toContain('section');
  });

  test('shadowed querySelector', () => {
    // arrange
    const el = target('<form data-t></form>');
    Object.defineProperty(el, 'querySelector', { value: document.createElement('input') });

    // act
    const result = getConversionCandidates(el);

    // assert
    expect(result).toContain('div');
  });

  test('table section keeps order', () => {
    // arrange
    const el = target('<table><thead></thead><tbody data-t></tbody></table>');

    // act
    const result = getConversionCandidates(el);

    // assert
    expect(result).toContain('tfoot');
    expect(result).not.toContain('thead');
  });
});

describe('isLeaf', () => {
  test.each([
    'area',
    'base',
    'br',
    'col',
    'embed',
    'hr',
    'img',
    'input',
    'link',
    'meta',
    'source',
    'track',
    'wbr',
    'IMG',
    'BR'
  ])('void element %s: true', (tag) => {
    expect(isLeaf(tag)).toBe(true);
  });

  test.each(['p', 'em', 'span', 'div', 'a', 'DIV'])('non-void element %s: false', (tag) => {
    expect(isLeaf(tag)).toBe(false);
  });
});
