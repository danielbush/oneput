import { describe, expect, test } from 'vitest';
import {
  buildParent,
  byId,
  div,
  em,
  findTokenByText,
  identifyChildren,
  inlineStyleHack,
  makeRoot,
  p,
  span
} from '../../../../test/util';
import {
  createToken,
  insertAfter,
  insertBefore,
  redoInsertAfter,
  redoInsertBefore,
  undoInsertAfter,
  undoInsertBefore
} from '../../token';
import { detokenizeLine, tokenizeLineAt } from '../../tokenize';
import { JSED_ANCHOR_CLASS } from '../../../core/taxonomy';
import {
  recSplitAfterChild,
  recSplitBeforeChild,
  redoRecSplit,
  splitAfterChild,
  splitBeforeChild,
  undoRecSplit
} from '../split';

describe('splitAfterChild', () => {
  test('peer receives all nodes after the child', () => {
    // arrange
    const doc = makeRoot(
      div(
        { id: 'outer' },
        div({ id: 'child' }) + p({ id: 'after1' }, 'one') + p({ id: 'after2' }, 'two')
      )
    );
    const child = byId(doc, 'child');
    const after1 = byId(doc, 'after1');
    const after2 = byId(doc, 'after2');

    // act
    const result = splitAfterChild(child);

    // assert
    expect(Array.from(result.peer.childNodes)).toEqual([after1, after2]);
    expect(child.nextSibling).toBeNull();
  });
});

describe('splitBeforeChild', () => {
  test('peer receives the child and all following nodes', () => {
    // arrange
    const doc = makeRoot(
      div(
        { id: 'outer' },
        p({ id: 'before' }, 'zero') + div({ id: 'child' }) + p({ id: 'after' }, 'one')
      )
    );
    const outer = byId(doc, 'outer');
    const before = byId(doc, 'before');
    const child = byId(doc, 'child');
    const after = byId(doc, 'after');

    // act
    const result = splitBeforeChild(child);

    // assert
    expect(Array.from(result.peer.childNodes)).toEqual([child, after]);
    expect(Array.from(outer.childNodes)).toEqual([before]);
  });
});

describe('recSplitAfterChild', () => {
  test('splits the tree at the child up to the ceiling, peers hold everything after', () => {
    // arrange — child is 3 levels deep, with trailing content at each level
    const doc = makeRoot(
      div(
        { id: 'l1' },
        div(
          { id: 'l2' },
          div(
            { id: 'l3' }, //
            span({ id: 'child' }, 'C') + span('a3')
          ) + span('a2')
        ) + span('a1')
      )
    );
    const l1 = byId(doc, 'l1');
    const child = byId(doc, 'child');

    // act — split up to and including l1
    const result = recSplitAfterChild(child, (el) => el === l1);

    // assert — bottom split excludes the child, the climbing splits include their peer
    expect(result.action).toBe('recursive-split-after-child');
    expect(result.splits.map((s) => s.action)).toEqual([
      'split-after-child',
      'split-before-child',
      'split-before-child'
    ]);

    // root now holds the original l1 (child side) and one new peer (after side)
    expect(doc.root.children).toHaveLength(2);
    const [left, right] = Array.from(doc.root.children);
    expect(left).toBe(l1);
    expect(left.textContent).toBe('C');
    expect(right.textContent).toBe('a3a2a1');

    // the peer tree preserves the 3-deep nesting: peer > div > div > span('a3')
    const deepest = right.firstElementChild?.firstElementChild?.firstElementChild;
    expect(deepest?.tagName).toBe('SPAN');
    expect(deepest?.textContent).toBe('a3');
  });
});

describe('recSplitBeforeChild', () => {
  test('splits the tree before the child up to the ceiling, peers hold the child and everything after', () => {
    // arrange — child is 3 levels deep, with trailing content at each level
    const doc = makeRoot(
      div(
        { id: 'l1' },
        div(
          { id: 'l2' },
          div(
            { id: 'l3' }, //
            span({ id: 'child' }, 'C') + span('a3')
          ) + span('a2')
        ) + span('a1')
      )
    );
    const l1 = byId(doc, 'l1');
    const child = byId(doc, 'child');

    // act — split up to and including l1
    const result = recSplitBeforeChild(child, (el) => el === l1);

    // assert — every level is a before-split, so the child moves onto the peer side
    expect(result.action).toBe('recursive-split-before-child');
    expect(result.splits.map((s) => s.action)).toEqual([
      'split-before-child',
      'split-before-child',
      'split-before-child'
    ]);

    // root holds the original l1 (now drained) and one new peer holding the child side
    expect(doc.root.children).toHaveLength(2);
    const [left, right] = Array.from(doc.root.children);
    expect(left).toBe(l1);
    expect(left.textContent).toBe('');
    expect(right.textContent).toBe('Ca3a2a1');

    // the peer tree preserves the 3-deep nesting: peer > div > div > span('C')
    const deepest = right.firstElementChild?.firstElementChild?.firstElementChild;
    expect(deepest).toBe(child);
    expect(deepest?.textContent).toBe('C');
  });
});

describe('undoRecSplit / redoRecSplit', () => {
  test('split-before-child: tombstones before child in peer return to peer on redo', () => {
    // arrange
    const one = createToken('one');
    const parent = buildParent(one);
    buildParent(parent);

    const split = recSplitBeforeChild(one, (el) => el === parent);
    const { peer } = split.bottomSplit;
    const inserted = insertBefore(createToken('aa'), one);
    undoInsertBefore(inserted);

    // act
    undoRecSplit(split);
    redoRecSplit(split);
    redoInsertBefore(inserted);

    // assert
    expect(identifyChildren(parent)).toEqual([]);
    expect(identifyChildren(peer)).toEqual(['aa', '[nodeType=3:" "]', 'one']);
  });

  test('split-after-child: tombstones after child in parent stay in parent on redo', () => {
    // arrange
    const one = createToken('one');
    const two = createToken('two');
    const parent = buildParent(one, document.createTextNode(' '), two);
    buildParent(parent);

    const split = recSplitAfterChild(one, (el) => el === parent);
    const { peer } = split.bottomSplit;
    const inserted = insertAfter(createToken('extra'), one);
    undoInsertAfter(inserted);

    // act
    undoRecSplit(split);
    redoRecSplit(split);
    redoInsertAfter(inserted);

    // assert
    expect(identifyChildren(parent)).toEqual(['one', '[nodeType=3:" "]', 'extra']);
    expect(identifyChildren(peer)).toEqual(['[nodeType=3:" "]', 'two']);
  });

  test('split-after-child with empty peer: trailing tombstones in parent stay in parent on redo', () => {
    // arrange
    const one = createToken('one');
    const parent = buildParent(one);
    buildParent(parent);

    const split = recSplitAfterChild(one, (el) => el === parent);
    const { peer } = split.bottomSplit;
    const inserted = insertAfter(createToken('extra'), one);
    undoInsertAfter(inserted);

    // act
    undoRecSplit(split);
    redoRecSplit(split);
    redoInsertAfter(inserted);

    // assert
    expect(identifyChildren(parent)).toEqual(['one', '[nodeType=3:" "]', 'extra']);
    expect(identifyChildren(peer)).toEqual([]);
  });

  test('repeated undo/redo preserves split boundary', () => {
    // arrange
    const one = createToken('one');
    const parent = buildParent(one);
    buildParent(parent);

    const split = recSplitBeforeChild(one, (el) => el === parent);
    const { peer } = split.bottomSplit;
    const inserted = insertBefore(createToken('aa'), one);

    // act
    undoInsertBefore(inserted);
    undoRecSplit(split);
    redoRecSplit(split);
    redoInsertBefore(inserted);

    undoInsertBefore(inserted);
    undoRecSplit(split);
    redoRecSplit(split);
    redoInsertBefore(inserted);

    // assert
    expect(identifyChildren(parent)).toEqual([]);
    expect(identifyChildren(peer)).toEqual(['aa', '[nodeType=3:" "]', 'one']);
  });

  test.each([
    { split: 'before', recSplit: recSplitBeforeChild, kept: 'one ', moved: 'two three' },
    { split: 'after', recSplit: recSplitAfterChild, kept: 'one two', moved: ' three' }
  ])('split-$split-child: parent detokenized after undo', ({ recSplit, kept, moved }) => {
    // arrange
    const doc = makeRoot(p({ id: 'p1' }, 'one two three'));
    const parent = byId(doc, 'p1');
    tokenizeLineAt(parent);
    const split = recSplit(findTokenByText(parent, 'two'), (el) => el === parent);
    const { peer } = split.bottomSplit;
    undoRecSplit(split);
    detokenizeLine(parent);

    // act
    redoRecSplit(split);

    // assert
    expect(identifyChildren(parent)).toEqual([`[nodeType=3:"${kept}"]`]);
    expect(identifyChildren(peer)).toEqual([`[nodeType=3:"${moved}"]`]);
  });

  test('nested levels: LINE detokenized after undo', () => {
    // arrange
    const doc = makeRoot(p({ id: 'p1' }, em({ id: 'em1', ...inlineStyleHack }, 'one two'), ' end'));
    const parent = byId(doc, 'p1');
    const em1 = byId(doc, 'em1');
    tokenizeLineAt(parent);
    const split = recSplitBeforeChild(findTokenByText(parent, 'two'), (el) => el === parent);
    undoRecSplit(split);
    detokenizeLine(parent);

    // act
    redoRecSplit(split);

    // assert
    expect(em1.textContent).toBe('one ');
    expect(parent.textContent).toBe('one ');
    expect(split.bottomSplit.peer.textContent).toBe('two');
    expect(split.topSplit.peer.textContent).toBe('two end');
    expect(split.bottomSplit.peer.parentNode).toBe(split.topSplit.peer);
  });

  test('empty peer: parent detokenized after undo', () => {
    // arrange
    const doc = makeRoot(p({ id: 'p1' }, 'one'));
    const parent = byId(doc, 'p1');
    tokenizeLineAt(parent);
    const split = recSplitAfterChild(findTokenByText(parent, 'one'), (el) => el === parent);
    undoRecSplit(split);
    detokenizeLine(parent);

    // act
    redoRecSplit(split);

    // assert
    expect(parent.textContent).toBe('one');
    expect(split.bottomSplit.peer.childNodes).toHaveLength(0);
  });

  test('redo without undo throws', () => {
    // arrange
    const one = createToken('one');
    const parent = buildParent(one);
    buildParent(parent);
    const split = recSplitBeforeChild(one, (el) => el === parent);

    // act & assert
    expect(() => redoRecSplit(split)).toThrow('undo has not run');
  });
});

describe('split UNIQUE_ATTRIBUTES', () => {
  const unique = ['id', 'data-idable'];
  const values = (el: Element) => unique.map((name) => el.getAttribute(name));

  test('before first child: move to peer, undo, redo', () => {
    // arrange
    const doc = makeRoot(
      '<p id="p1" data-idable="u1"><em id="e1" data-idable="u2"><span id="c">a</span></em></p>'
    );
    const parent = byId(doc, 'p1');

    // act
    const result = recSplitBeforeChild(byId(doc, 'c'), (el) => el === parent, unique);
    const peer = result.topSplit.peer;
    const innerPeer = result.bottomSplit.peer;

    // assert
    expect([parent, peer, innerPeer].map(values)).toEqual([
      [null, null],
      ['p1', 'u1'],
      ['e1', 'u2']
    ]);

    // act
    undoRecSplit(result);

    // assert
    expect(values(parent)).toEqual(['p1', 'u1']);
    expect(values(parent.querySelector('em')!)).toEqual(['e1', 'u2']);

    // act
    redoRecSplit(result);

    // assert
    expect([parent, peer, innerPeer].map(values)).toEqual([
      [null, null],
      ['p1', 'u1'],
      ['e1', 'u2']
    ]);
  });

  test('mid split: stay on parent', () => {
    // arrange
    const doc = makeRoot('<p id="p1" data-idable="u1"><span>a</span><span id="c">b</span></p>');

    // act
    const { parent, peer } = splitBeforeChild(byId(doc, 'c'), unique);

    // assert
    expect([parent, peer].map(values)).toEqual([
      ['p1', 'u1'],
      [null, null]
    ]);
  });

  test('authored void element before child: stay on parent', () => {
    // arrange
    const doc = makeRoot('<p id="p1" data-idable="u1"><br><span id="c">b</span></p>');

    // act
    const { parent, peer } = splitBeforeChild(byId(doc, 'c'), unique);

    // assert
    expect([parent, peer].map(values)).toEqual([
      ['p1', 'u1'],
      [null, null]
    ]);
  });

  test('neither side has content: stay on parent', () => {
    // arrange
    const doc = makeRoot(
      `<p id="p1" data-idable="u1"><span id="c" class="${JSED_ANCHOR_CLASS}"></span></p>`
    );

    // act
    const { parent, peer } = splitBeforeChild(byId(doc, 'c'), unique);

    // assert
    expect([parent, peer].map(values)).toEqual([
      ['p1', 'u1'],
      [null, null]
    ]);
  });

  test.each([
    { side: 'before', split: recSplitBeforeChild },
    { side: 'after', split: recSplitAfterChild }
  ])('empty line with wrapped anchor, split $side: stay on parent', ({ split }) => {
    // arrange
    const doc = makeRoot(
      `<p id="p1" data-idable="u1"><em><span id="c" class="${JSED_ANCHOR_CLASS}"></span></em></p>`
    );
    const parent = byId(doc, 'p1');

    // act
    const result = split(byId(doc, 'c'), (el) => el === parent, unique);

    // assert
    expect([parent, result.topSplit.peer].map(values)).toEqual([
      ['p1', 'u1'],
      [null, null]
    ]);
  });
});
