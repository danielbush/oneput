import { describe, expect, test } from 'vitest';
import { byId, makeRoot } from '../../../../test/util.js';
import {
  JSED_FOCUS_CLASS,
  JSED_FOCUS_SIBLING,
  JSED_IMPLICIT_CLASS,
  JSED_MARCHING_ANTS_CLASS
} from '../../../core/taxonomy.js';
import {
  convertElement,
  getConversionCandidates,
  redoConvertElement,
  undoConvertElement
} from '../convert.js';
import { moveAttributes, stripAttributes } from '../../attributes.js';

describe('convertElement', () => {
  test('keeps authored attributes through undo and redo', () => {
    // arrange
    const html = '<p id="p1" data-idable="u1" class="author" title="t">a</p>';
    const element = byId(makeRoot(html), 'p1');

    // act
    const op = convertElement(element, 'h2')!;

    // assert
    const names = ['id', 'data-idable', 'class', 'title'];
    expect(names.map((n) => op.newElement.getAttribute(n))).toEqual(['p1', 'u1', 'author', 't']);

    // act
    undoConvertElement(op);

    // assert
    expect(element.isConnected).toBe(true);
    expect(names.map((n) => element.getAttribute(n))).toEqual(['p1', 'u1', 'author', 't']);

    // act
    redoConvertElement(op);

    // assert
    expect(op.newElement.isConnected).toBe(true);
    expect(names.map((n) => op.newElement.getAttribute(n))).toEqual(['p1', 'u1', 'author', 't']);
  });

  test('drops transient classes', () => {
    // arrange
    const classes = [
      JSED_FOCUS_CLASS,
      JSED_FOCUS_SIBLING,
      JSED_MARCHING_ANTS_CLASS,
      JSED_IMPLICIT_CLASS
    ].join(' ');
    const element = byId(makeRoot(`<div id="d" class="${classes}">a</div>`), 'd');

    // act
    const op = convertElement(element, 'p')!;

    // assert
    expect(op.newElement.getAttributeNames()).toEqual(['id']);
  });

  test('attribute refused on new tag: null, DOM untouched', () => {
    // arrange
    const root = makeRoot('<div id="d" http-equiv="refresh">a</div>').root;
    const html = root.innerHTML;

    // act
    const op = convertElement(root.querySelector<HTMLElement>('#d')!, 'meta');

    // assert
    expect(op).toBeNull();
    expect(root.innerHTML).toBe(html);
  });

  test.each(['script', 'IFRAME', 'a b', ''])('refused tag %j: null, DOM untouched', (tagName) => {
    // arrange
    const root = makeRoot('<div id="d">a</div>').root;
    const html = root.innerHTML;

    // act
    const op = convertElement(root.querySelector<HTMLElement>('#d')!, tagName);

    // assert
    expect(op).toBeNull();
    expect(root.innerHTML).toBe(html);
  });

  test('clobbering form', () => {
    // arrange
    const { root } = makeRoot('<form id="f" title="t"><input id="i"></form><div></div>');
    const form = root.querySelector('form')!;
    const other = root.querySelector('div')!;
    const input = root.querySelector('input')!;
    // happy-dom lacks form named properties, so shadow them as a browser would.
    const names = [
      ...['attributes', 'childNodes', 'children', 'ownerDocument', 'cloneNode'],
      ...['getAttributeNode', 'setAttributeNode', 'removeAttribute'],
      ...['append', 'before', 'remove', 'replaceWith']
    ];
    for (const name of names) Object.defineProperty(form, name, { value: input });

    // act
    const op = convertElement(form, 'div')!;
    undoConvertElement(op);
    redoConvertElement(op);
    undoConvertElement(op);
    moveAttributes(form, other, ['title']);
    stripAttributes(form, ['id']);

    // assert
    expect(root.innerHTML).toBe('<form><input></form><div title="t"></div>');
  });
});

describe('getConversionCandidates', () => {
  test.each(['root', 'outside root', 'no element'])('%s: none', (name) => {
    // arrange
    const { root } = makeRoot('<p>a</p>');
    const el = { root, 'outside root': document.body, 'no element': null }[name]!;

    // act
    const result = getConversionCandidates(el, root);

    // assert
    expect(result).toEqual([]);
  });
});
