import { describe, test, expect } from 'vitest';
import {
  a,
  buildParent,
  byId,
  div,
  em,
  identifyChildren,
  inlineStyleHack,
  makeRoot,
  p,
  s,
  t
} from '../../../test/util.js';
import { createAnchor } from '../anchor.js';
import { removeSeparator } from '../space.js';
import { createToken, remove } from '../token.js';
import { detokenize, detokenizeLine, tokenizeLineAt } from '../tokenize.js';
import { isDeletedToken, JSED_ANCHOR_CLASS, JSED_TOKEN_CLASS } from '../../core/taxonomy.js';

describe('tokenizeLineAt', () => {
  test('simple LINE: <p>foo bar baz</p>', () => {
    // arrange
    const doc = makeRoot(p({ id: 'p1' }, 'foo bar baz'));
    const p1 = byId(doc, 'p1');

    // act
    const first = tokenizeLineAt(p1);

    // assert
    expect(first!.textContent!.trim()).toBe('foo');
    const tokens = Array.from(p1.querySelectorAll('.jsed-token'));
    expect(tokens.map((token) => token.textContent)).toEqual(['foo', 'bar', 'baz']);
    expect(p1.childNodes).toHaveLength(5);
    expect(p1.childNodes[0]).toBe(tokens[0]);
    expect(p1.childNodes[2]).toBe(tokens[1]);
    expect(p1.childNodes[4]).toBe(tokens[2]);
    expect(p1.childNodes[1]?.nodeType).toBe(Node.TEXT_NODE);
    expect(p1.childNodes[1]?.textContent).toBe(' ');
    expect(p1.childNodes[3]?.nodeType).toBe(Node.TEXT_NODE);
    expect(p1.childNodes[3]?.textContent).toBe(' ');
  });

  test('preserves an existing SEPARATOR between inline elements', () => {
    // arrange
    const doc = makeRoot('<p id="p1"><em>foo</em> <em>bar</em></p>');
    const p1 = byId(doc, 'p1');
    const separator = p1.childNodes[1];

    // act
    tokenizeLineAt(p1);

    // assert
    expect(p1.childNodes[1]).toBe(separator);
  });

  test('complex LINE: <p>foo <em>bar</em> baz</p>', () => {
    // arrange
    const doc = makeRoot(p({ id: 'p1' }, 'foo ', em(inlineStyleHack, 'bar'), ' baz'));
    const p1 = byId(doc, 'p1');

    // act
    const first = tokenizeLineAt(p1);

    // assert
    expect(first!.textContent!.trim()).toBe('foo');
    const directTokens = Array.from(p1.children).filter((child) =>
      child.classList.contains('jsed-token')
    );
    expect(directTokens.map((token) => token.textContent)).toEqual(['foo', 'baz']);
    expect(p1.childNodes[1]?.nodeType).toBe(Node.TEXT_NODE);
    expect(p1.childNodes[1]?.textContent).toBe(' ');
    const em1 = p1.querySelector('em') as HTMLElement;
    expect(em1.querySelectorAll('.jsed-token')).toHaveLength(1);
    expect(em1.querySelector('.jsed-token')?.textContent).toBe('bar');
    expect(p1.childNodes[3]?.nodeType).toBe(Node.TEXT_NODE);
    expect(p1.childNodes[3]?.textContent).toBe(' ');
  });

  test('TOKEN after OPAQUE', () => {
    // arrange
    const doc = makeRoot(
      p(
        { id: 'p1' }, //
        'aaa ',
        '<span class="katex" style="display:inline;">x²</span>',
        ' bbb'
      )
    );
    const p1 = byId(doc, 'p1');

    // act
    const first = tokenizeLineAt(p1);
    const tokens = p1.querySelectorAll('.jsed-token');
    const afterOpaque = tokens[1] as HTMLElement;

    // assert
    expect(first!.textContent!.trim()).toBe('aaa');
    expect(tokens.length).toBe(2);
    expect(afterOpaque.textContent).toBe('bbb');
  });

  test('OPAQUE as first LINE_SIBLING', () => {
    // arrange
    const doc = makeRoot(
      p({ id: 'p1' }, '<span class="katex" style="display:inline;">x²</span>', ' bbb')
    );
    const p1 = byId(doc, 'p1');

    // act
    const first = tokenizeLineAt(p1)!;

    // assert
    expect(first.textContent).toBe('x²');
  });

  test('em around OPAQUE as first LINE_SIBLING', () => {
    // arrange
    const doc = makeRoot(
      p(
        { id: 'p1' },
        em(inlineStyleHack, '<span class="katex" style="display:inline;">x²</span>'),
        ' bbb'
      )
    );
    const p1 = byId(doc, 'p1');

    // act
    const first = tokenizeLineAt(p1)!;

    // assert
    expect(first.textContent).toBe('x²');
  });

  test('OPAQUE at end of LINE: no TOKEN to pad', () => {
    // arrange
    const doc = makeRoot(
      p({ id: 'p1' }, 'aaa ', '<span class="katex" style="display:inline;">x²</span>')
    );
    const p1 = byId(doc, 'p1');

    // act
    tokenizeLineAt(p1);
    const tokens = p1.querySelectorAll('.jsed-token');

    // assert
    expect(tokens.length).toBe(1);
  });

  test("adjacent OPAQUE's: TOKEN after second OPAQUE is not yet marked padded during tokenizeLine", () => {
    // arrange
    const doc = makeRoot(
      p(
        { id: 'p1' },
        'aaa ',
        '<span class="katex" style="display:inline;">x²</span>',
        '<span class="katex" style="display:inline;">y³</span>',
        ' bbb'
      )
    );
    const p1 = byId(doc, 'p1');

    // act
    tokenizeLineAt(p1);
    const tokens = p1.querySelectorAll('.jsed-token');
    const afterSecondOpaque = tokens[tokens.length - 1] as HTMLElement;

    // assert
    expect(afterSecondOpaque.textContent).toBe('bbb');
  });

  test('NESTED_LINE: <div><div>nested</div>outer</div>', () => {
    // arrange — trailing text after a FOCUSABLE now stays in the same
    // LINE, so tokenizeLine recurses into div2 and then tokenizes "outer" on
    // the outer LINE directly.
    const doc = makeRoot(
      div(
        { id: 'div1' }, //
        div({ id: 'div2' }, 'nested'),
        'outer'
      )
    );
    const div1 = byId(doc, 'div1');

    // act
    const first = tokenizeLineAt(div1);

    // assert — first TOKEN is "nested" (inside div2), "outer" remains directly
    // under the outer LINE
    expect(first).not.toBeNull();
    expect(first!.textContent!.trim()).toBe('nested');
    const outerTokens = Array.from(div1.querySelectorAll('.jsed-token'));
    expect(outerTokens.map((t) => t.textContent!.trim())).toEqual(['nested', 'outer']);
  });

  test('text before NESTED_LINE: <div>outer<div>nested</div></div>', () => {
    // arrange
    const doc = makeRoot(
      div(
        { id: 'div1' }, //
        'outer',
        div({ id: 'div2' }, 'nested')
      )
    );
    const div1 = byId(doc, 'div1');

    // act
    const first = tokenizeLineAt(div1);

    // assert — "outer" tokenized at div1 level, "nested" tokenized inside div2
    expect(first!.textContent!.trim()).toBe('outer');
    expect(byId(doc, 'div2').querySelector('.jsed-token')!.textContent!.trim()).toBe('nested');
  });

  test('only NESTED_LINE, no text: <div><div>nested</div></div>', () => {
    // arrange
    const doc = makeRoot(div({ id: 'div1' }, div({ id: 'div2' }, 'nested')));
    const div1 = byId(doc, 'div1');

    // act
    const first = tokenizeLineAt(div1);

    // assert — recurses into div2 and tokenizes "nested"
    expect(first).not.toBeNull();
    expect(first!.textContent!.trim()).toBe('nested');
  });

  test('inline-block: <p>outer<span style="display:inline-block">nested</span></p>', () => {
    // arrange — inline-block span marked transparent
    const doc = makeRoot(
      p(
        { id: 'p1' }, //
        'outer',
        `<span id="span1" style="display:inline-block;">nested</span>`
      )
    );
    const p1 = byId(doc, 'p1');

    // act
    const first = tokenizeLineAt(p1);

    // assert — "outer" tokenized at p1 level, "nested" tokenized inside the span
    expect(first!.textContent!.trim()).toBe('outer');
    expect(
      doc.document.getElementById('span1')!.querySelector('.jsed-token')!.textContent!.trim()
    ).toBe('nested');
  });

  test('nested div at middle: <div>aaa <div>nested</div> bbb</div>', () => {
    // arrange — trailing text after a FOCUSABLE now stays directly on
    // the outer LINE rather than moving into an IMPLICIT_LINE.
    const doc = makeRoot(
      div(
        { id: 'div1' },
        'aaa ',
        div(
          { id: 'div2' }, //
          'nested'
        ),
        ' bbb'
      )
    );
    const div1 = byId(doc, 'div1');

    // act
    const first = tokenizeLineAt(div1);

    // assert — tokenizeLine should tokenize both "aaa" and "bbb" on the outer LINE
    expect(first).not.toBeNull();
    expect(first!.textContent!.trim()).toBe('aaa');
    const outerTokens = Array.from(div1.querySelectorAll(`.${JSED_TOKEN_CLASS}`));
    expect(outerTokens.map((t) => t.textContent!)).toEqual(['aaa', 'nested', 'bbb']);
  });

  test('tokenizeLine recurses into children', () => {
    // arrange — p1 and p2 marked transparent so tokenizeLine descends into them
    const doc = makeRoot(
      div(
        { id: 'div1' },
        p(
          { id: 'p1' },
          'foo ', //
          em(inlineStyleHack, 'bar'),
          ' baz'
        ),
        p(
          { id: 'p2' }, //
          'foo ',
          em(inlineStyleHack, 'bar'),
          ' baz'
        )
      )
    );
    const div1 = byId(doc, 'div1');

    // act
    tokenizeLineAt(div1);

    // assert — both p1 and p2 are FOCUSABLE's, so both are tokenized
    expect(byId(doc, 'p1').querySelector('.jsed-token')).not.toBeNull();
    expect(byId(doc, 'p2').querySelector('.jsed-token')).not.toBeNull();
  });

  test('should not over-tokenize deleted tokens', () => {
    // arrange
    const doc = makeRoot(p({ id: 'p1' }, t('foo', { deleted: true }), s(), t('bar')));
    const p1 = byId(doc, 'p1');
    let foo = p1.firstElementChild as HTMLElement;
    expect(isDeletedToken(foo)).toBe(true);

    // act
    tokenizeLineAt(p1);

    // assert
    foo = p1.firstElementChild as HTMLElement;
    expect(isDeletedToken(foo)).toBe(true);
    expect(foo.firstChild?.nodeValue).toBe('foo');
  });
});

describe('detokenize', () => {
  test('deleted token: remains in the DOM', () => {
    // arrange
    const doc = makeRoot(p({ id: 'p1' }, t('foo', { deleted: true }), s(), t('bar')));
    const p1 = byId(doc, 'p1');

    // act
    detokenize(p1);

    // assert
    expect(isDeletedToken(p1.firstElementChild)).toBe(true);
    expect(p1.querySelectorAll('.jsed-token')).toHaveLength(1);
    expect(p1.textContent).toBe('foo bar');
  });
});

describe('detokenizeLine', () => {
  test('simple LINE round-trips back to plain text', () => {
    // arrange
    const doc = makeRoot(p({ id: 'p1' }, 'foo bar baz'));
    const p1 = byId(doc, 'p1');
    tokenizeLineAt(p1);

    // act
    detokenizeLine(p1);

    // assert
    expect(p1.innerHTML).toBe('foo bar baz');
    expect(p1.querySelector('.jsed-token')).toBeNull();
  });

  test('INLINE_FLOW round-trips back to plain text structure', () => {
    // arrange
    const doc = makeRoot(p({ id: 'p1' }, 'foo ', em(inlineStyleHack, 'bar'), ' baz'));
    const p1 = byId(doc, 'p1');
    const initialHtml = p1.innerHTML;
    tokenizeLineAt(p1);

    // act
    detokenizeLine(p1);

    // assert
    expect(p1.innerHTML).toBe(initialHtml);
    expect(p1.querySelector('.jsed-token')).toBeNull();
  });

  test('FOCUSABLE round-trips back to plain text structure', () => {
    // arrange
    const doc = makeRoot(
      div(
        { id: 'div1' }, //
        div({ id: 'div2' }, 'nested'),
        ' outer'
      )
    );
    const div1 = byId(doc, 'div1');
    const initialHtml = div1.innerHTML;
    tokenizeLineAt(div1);

    // act
    detokenizeLine(div1);

    // assert
    expect(div1.innerHTML).toBe(initialHtml);
    expect(div1.querySelector('.jsed-token')).toBeNull();
  });

  test('nested LINE', () => {
    // arrange
    const doc = makeRoot(
      div(
        { id: 'div1' }, //
        p({ id: 'p1' }, 'foo bar'),
        ' outer'
      )
    );
    const div1 = byId(doc, 'div1');
    tokenizeLineAt(div1);

    // act
    detokenizeLine(div1);

    // assert
    expect(div1.querySelectorAll(`.${JSED_TOKEN_CLASS}`)).toHaveLength(0);
  });

  test('it should not remove ANCHOR tokens', () => {
    // arrange
    const doc = makeRoot(p({ id: 'p1' }, 'foo ', a(), ' bar'));
    const p1 = byId(doc, 'p1');
    const anchor = p1.querySelector(`.${JSED_ANCHOR_CLASS}`) as HTMLElement;
    tokenizeLineAt(p1);

    // act
    detokenizeLine(p1);

    // assert
    expect(p1.querySelector(`.${JSED_ANCHOR_CLASS}`)).toBe(anchor);
    expect(anchor.classList.contains(JSED_TOKEN_CLASS)).toBe(true);
    expect(Array.from(p1.querySelectorAll(`.${JSED_TOKEN_CLASS}`))).toEqual([anchor]);
    expect(p1.childNodes[0]?.textContent).toBe('foo ');
    expect(p1.childNodes[1]).toBe(anchor);
    expect(p1.childNodes[2]?.textContent).toBe(' bar');
  });

  test('it should not touch deleted tokens', () => {
    // arrange
    const doc = makeRoot(p({ id: 'p1' }, t('foo', { deleted: true }), s(), t('bar')));
    const p1 = byId(doc, 'p1');

    // act
    detokenizeLine(p1);

    // assert
    const foo = p1.firstElementChild;
    expect(isDeletedToken(foo)).toBe(true);
  });

  test('runs: end at tombstone, DELETE_MARKER and ANCHOR', () => {
    // arrange
    const [foo, bar, gone, baz, qux] = ['foo', 'bar', 'gone', 'baz', 'qux'].map((text) =>
      createToken(text)
    );
    const separators = Array.from({ length: 4 }, () => document.createTextNode(' '));
    const [s1, s2, s3, s4] = separators;
    const line = buildParent(foo, s1, bar, s2, gone, s3, baz, createAnchor(), s4, qux);
    remove(gone, false);
    removeSeparator(s3);

    // act
    const runs = detokenizeLine(line);

    // assert
    expect(identifyChildren(line)).toEqual([
      '[nodeType=3:"foo bar "]',
      'd("gone")',
      '[deleted-space]',
      '[nodeType=3:"baz"]',
      '[anchor]',
      '[nodeType=3:" qux"]'
    ]);
    expect(runs.map((run) => run.nodes)).toEqual([[foo, s1, bar, s2], [baz], [s4, qux]]);
    expect(runs.map((run) => run.expectedText)).toEqual(['foo bar ', 'baz', ' qux']);
  });

  test('run without a TOKEN: SEPARATOR keeps its identity', () => {
    // arrange
    const separator = document.createTextNode(' ');
    const line = buildParent(createAnchor(), separator, createAnchor());

    // act
    const runs = detokenizeLine(line);

    // assert
    expect(runs).toEqual([]);
    expect(line.childNodes[1]).toBe(separator);
  });
});
