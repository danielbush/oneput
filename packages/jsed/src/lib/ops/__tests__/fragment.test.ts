import { describe, expect, test } from 'vitest';
import {
  JSED_IMPLICIT_CLASS,
  JSED_OPAQUE_CLASS,
  JSED_TOKEN_FOCUS_CLASS
} from '../../core/taxonomy.js';
import {
  a,
  div,
  em,
  findTokenByText,
  frag,
  inlineStyleHack,
  link,
  makeRawRoot,
  p,
  rawById,
  s,
  sel,
  span,
  t
} from '../../../test/util.js';
import { createElementDeleteMarker, retainElementPosition } from '../focusable/retention.js';
import { conformInlinePaste, extractInline } from '../fragment.js';

const emphasis = (...children: string[]) => em(inlineStyleHack, ...children);

function tokens(root: HTMLElement, ...texts: string[]): HTMLElement[] {
  return texts.map((text) => findTokenByText(root, text));
}

describe('extractInline', () => {
  test('single token', () => {
    // arrange
    const root = makeRawRoot(p(t('hello'), s(), t('world')));

    // act
    const result = extractInline(tokens(root, 'world'), ['id']);

    // assert
    expect(result?.innerHTML).toBe('world');
    expect(result?.isConnected).toBe(false);
  });

  test('single token inside em', () => {
    // arrange
    const root = makeRawRoot(p(t('hello'), s(), emphasis(t('world'))));

    // act
    const result = extractInline(tokens(root, 'world'), ['id']);

    // assert
    expect(result?.innerHTML).toBe('<em style="display:inline;">world</em>');
  });

  test('forward selection across em', () => {
    // arrange
    const root = makeRawRoot(
      p(t('one'), s(), sel(t('two'), s()), emphasis(sel(t('three'), s()), t('four')))
    );

    // act
    const result = extractInline(tokens(root, 'two', 'three'), ['id']);

    // assert
    expect(result?.innerHTML).toBe('two <em style="display:inline;">three</em>');
  });

  test('backward selection: separator outside wrappers', () => {
    // arrange
    const root = makeRawRoot(
      p(sel(t('one')), s(), sel(t('two'), s()), emphasis(sel(t('three'))), s(), t('four'))
    );

    // act
    const result = extractInline(tokens(root, 'one', 'two', 'three'), ['id']);

    // assert
    expect(result?.innerHTML).toBe('one two <em style="display:inline;">three</em>');
  });

  test('nested inline elements', () => {
    // arrange
    const root = makeRawRoot(
      p(link({ ...inlineStyleHack, href: '/x' }, emphasis(t('one'), s(), t('two'))))
    );

    // act
    const result = extractInline(tokens(root, 'two'), ['id']);

    // assert
    expect(result?.innerHTML).toBe(
      '<a style="display:inline;" href="/x"><em style="display:inline;">two</em></a>'
    );
  });

  test('across LINEs: joined by one space', () => {
    // arrange
    const root = makeRawRoot(
      frag(p(t('one'), s(), t('two')), s('\n  '), div(p(emphasis(t('three')), s(), t('four'))))
    );

    // act
    const result = extractInline(tokens(root, 'two', 'three'), ['id']);

    // assert
    expect(result?.innerHTML).toBe('two <em style="display:inline;">three</em>');
  });

  test('IMPLICIT_LINE: wrapper dropped', () => {
    // arrange
    const root = makeRawRoot(
      div(span({ class: JSED_IMPLICIT_CLASS, ...inlineStyleHack }, t('one')), p(t('two')))
    );

    // act
    const result = extractInline(tokens(root, 'one', 'two'), ['id']);

    // assert
    expect(result?.innerHTML).toBe('one two');
  });

  test('UNIQUE_ATTRIBUTES: stripped from shells and descendants', () => {
    // arrange
    const unique = { ...inlineStyleHack, id: 'x', 'data-uid': '1' };
    const root = makeRawRoot(p(em(unique, t('one'), s(), em(unique, t('two')))));

    // act
    const result = extractInline(tokens(root, 'one', 'two'), ['id', 'data-uid']);

    // assert
    expect(result?.innerHTML).toBe(
      '<em style="display:inline;">one <em style="display:inline;">two</em></em>'
    );
  });

  test('INLINE_OPAQUE: token focus stripped', () => {
    // arrange
    const root = makeRawRoot(
      p(
        span(
          {
            id: 'opaque',
            class: `${JSED_OPAQUE_CLASS} ${JSED_TOKEN_FOCUS_CLASS}`,
            ...inlineStyleHack
          },
          'x+y'
        )
      )
    );

    // act
    const result = extractInline([rawById(root, 'opaque')], ['id']);

    // assert
    expect(result?.innerHTML).toBe(
      `<span class="${JSED_OPAQUE_CLASS}" style="display:inline;">x+y</span>`
    );
  });

  // No deleted-space marker here: happy-dom's Range.cloneContents stops at it.
  test('deleted token and deleted element: stripped', () => {
    // arrange
    const root = makeRawRoot(
      p(t('one'), s(), t('gone', { deleted: true }), emphasis(t('lost')), t('two'))
    );
    const lost = root.querySelector('em')!;
    retainElementPosition(lost, createElementDeleteMarker());

    // act
    const result = extractInline(tokens(root, 'one', 'two'), ['id']);

    // assert
    expect(result?.innerHTML).toBe('one two');
  });

  test('ANCHOR inside range: dropped', () => {
    // arrange
    const root = makeRawRoot(p(t('one'), a(), s(), t('two')));

    // act
    const result = extractInline(tokens(root, 'one', 'two'), ['id']);

    // assert
    expect(result?.innerHTML).toBe('one two');
  });

  test('ANCHOR only: null', () => {
    // arrange
    const root = makeRawRoot(p(a()));

    // act
    const result = extractInline([root.querySelector<HTMLElement>('p > span')!], ['id']);

    // assert
    expect(result).toBeNull();
  });

  test('empty list: null', () => {
    // act
    const result = extractInline([], ['id']);

    // assert
    expect(result).toBeNull();
  });

  test('deleted token only: null', () => {
    // arrange
    const root = makeRawRoot(p(emphasis(t('gone', { deleted: true }))));

    // act
    const result = extractInline(tokens(root, 'gone'), ['id']);

    // assert
    expect(result).toBeNull();
  });

  test('focus-off content inside range: dropped', () => {
    // arrange
    const root = makeRawRoot(
      p(t('one'), s(), em({ 'data-jsed-focus': 'off', ...inlineStyleHack }, 'skip'), t('two'))
    );

    // act
    const result = extractInline(tokens(root, 'one', 'two'), ['id']);

    // assert
    expect(result?.innerHTML).toBe('one two');
  });

  test('focus-off void element inside range: kept', () => {
    // arrange
    const root = makeRawRoot(p(t('one'), '<br data-jsed-focus="off">', t('two')));

    // act
    const result = extractInline(tokens(root, 'one', 'two'), ['id']);

    // assert
    expect(result?.innerHTML).toBe('one<br data-jsed-focus="off">two');
  });

  test('source: unchanged', () => {
    // arrange
    const root = makeRawRoot(p({ id: 'line' }, sel(t('one'), s()), emphasis(sel(t('two')))));
    const before = root.cloneNode(true);

    // act
    extractInline(tokens(root, 'one', 'two'), ['id']);

    // assert
    expect(root.isEqualNode(before)).toBe(true);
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
