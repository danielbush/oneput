import { describe, expect, test } from 'vitest';
import {
  canWrapNodeWith,
  getAllowableChildOptions,
  getAllowableInsertAfterTags,
  getAllowableInsertAfterOptions,
  getAllowableInsertBeforeTags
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
    expect(ids(getAllowableChildOptions('thead'))).toEqual(['tr-heading']);
  });

  test('tbody appends cell rows', () => {
    expect(ids(getAllowableChildOptions('tbody'))).toEqual(['tr-cell']);
  });

  test('tfoot appends cell rows', () => {
    expect(ids(getAllowableChildOptions('tfoot'))).toEqual(['tr-cell']);
  });

  test('phrasing parent append includes bare leaf options', () => {
    expect(ids(getAllowableChildOptions('span'))).toContain('br');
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

    expect(getAllowableInsertAfterTags(tbody)).toEqual(['tbody', 'tfoot', 'tr']);
    expect(ids(getAllowableInsertAfterOptions(tbody))).toContain('tfoot');
  });

  test('ignorable table child is skipped', () => {
    // arrange
    const tbody = tableChild('tbody');
    tbody.after(document.createElement('template'));

    // act & assert
    expect(getAllowableInsertAfterTags(tbody)).toEqual(['tbody', 'tfoot', 'tr']);
  });

  test('tbody can insert table header before it when missing', () => {
    const tbody = tableChild('tbody');

    expect(getAllowableInsertBeforeTags(tbody)).toEqual(['thead', 'tbody', 'tr']);
  });

  test('tbody does not offer duplicate table header or footer', () => {
    const tbody = tableChild('thead', 'tbody', 'tfoot');

    expect(getAllowableInsertBeforeTags(tbody)).toEqual(['tbody', 'tr']);
    expect(getAllowableInsertAfterTags(tbody)).toEqual(['tbody', 'tr']);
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
