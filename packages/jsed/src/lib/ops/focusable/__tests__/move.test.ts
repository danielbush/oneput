import { describe, expect, test } from 'vitest';
import {
  a,
  byId,
  em,
  frag,
  identifyChildren,
  makeRoot,
  p,
  s,
  strong,
  t
} from '../../../../test/util';
import { isAnchor, JSED_IMPLICIT_CLASS } from '../../../core/taxonomy';
import { addImplicitLines } from '../../implicitLine';
import { isMoveInPlace, moveElement, type MovePlacement } from '../move';

describe('isMoveInPlace', () => {
  test('authored text between elements is not in place', () => {
    // arrange
    const doc = makeRoot(
      frag(p({ id: 'p1' }, em({ id: 'em1' }, 'a'), 'hello', strong({ id: 's1' }, 'b')))
    );

    // act
    const inPlace = isMoveInPlace(byId(doc, 's1'), { type: 'after', ref: byId(doc, 'em1') });

    // assert
    expect(inPlace).toBe(false);
  });

  test('delete marker between elements is ignored', () => {
    // arrange
    const marker = '<template class="jsed-deleted jsed-ignore"></template>';
    const doc = makeRoot(
      frag(p({ id: 'p1' }, em({ id: 'em1' }, 'a'), marker, strong({ id: 's1' }, 'b')))
    );

    // act
    const inPlace = isMoveInPlace(byId(doc, 's1'), { type: 'after', ref: byId(doc, 'em1') });

    // assert
    expect(inPlace).toBe(true);
  });

  test('adjacent element is in place', () => {
    // arrange
    const doc = makeRoot(frag(p({ id: 'p1' }, em({ id: 'em1' }, 'a'), strong({ id: 's1' }, 'b'))));

    // act
    const inPlace = isMoveInPlace(byId(doc, 's1'), { type: 'after', ref: byId(doc, 'em1') });

    // assert
    expect(inPlace).toBe(true);
  });

  describe('between ANCHORs', () => {
    // [ANCHOR]<em>a</em>[ANCHOR]<strong>b</strong>[ANCHOR]
    const setup = () => {
      const doc = makeRoot(
        frag(p({ id: 'p1' }, a(), em({ id: 'em1' }, 'a'), a(), strong({ id: 's1' }, 'b'), a()))
      );
      const [leading, middle, trailing] = Array.from(byId(doc, 'p1').children).filter(
        isAnchor
      ) as HTMLElement[];
      return {
        parent: byId(doc, 'p1'),
        em1: byId(doc, 'em1'),
        s1: byId(doc, 's1'),
        leading,
        middle,
        trailing
      };
    };
    type Nodes = ReturnType<typeof setup>;

    test.each<[string, (n: Nodes) => [HTMLElement, MovePlacement], boolean]>([
      ['after previous element', (n) => [n.s1, { type: 'after', ref: n.em1 }], true],
      ['before next element', (n) => [n.em1, { type: 'before', ref: n.s1 }], true],
      ['append last element', (n) => [n.s1, { type: 'append', parent: n.parent }], true],
      ['after own trailing ANCHOR', (n) => [n.em1, { type: 'after', ref: n.middle }], true],
      ['before own trailing ANCHOR', (n) => [n.em1, { type: 'before', ref: n.middle }], true],
      ['after own leading ANCHOR', (n) => [n.em1, { type: 'after', ref: n.leading }], true],
      ['before own leading ANCHOR', (n) => [n.em1, { type: 'before', ref: n.leading }], true],
      [
        'last element after trailing ANCHOR',
        (n) => [n.s1, { type: 'after', ref: n.trailing }],
        true
      ],
      ['after itself', (n) => [n.em1, { type: 'after', ref: n.em1 }], true],
      ['before itself', (n) => [n.em1, { type: 'before', ref: n.em1 }], true],
      ['ANCHOR before next element', (n) => [n.leading, { type: 'before', ref: n.em1 }], true],
      ['after next element', (n) => [n.em1, { type: 'after', ref: n.s1 }], false],
      ['before previous element', (n) => [n.s1, { type: 'before', ref: n.em1 }], false],
      ['append first element', (n) => [n.em1, { type: 'append', parent: n.parent }], false],
      ['after another trailing ANCHOR', (n) => [n.em1, { type: 'after', ref: n.trailing }], false],
      ['before another leading ANCHOR', (n) => [n.s1, { type: 'before', ref: n.leading }], false],
      ['ANCHOR past an element', (n) => [n.leading, { type: 'after', ref: n.em1 }], false]
    ])('%s', (_name, getMove, expected) => {
      // arrange
      const [element, placement] = getMove(setup());

      // act
      const inPlace = isMoveInPlace(element, placement);

      // assert
      expect(inPlace).toBe(expected);
    });
  });

  test('ANCHOR, whitespace and deleted token between elements are ignored', () => {
    // arrange
    const deleted = t('x', { deleted: true });
    const doc = makeRoot(
      frag(p({}, em({ id: 'em1' }, 'a'), a(), s(), deleted, strong({ id: 's1' }, 'b')))
    );

    // act
    const inPlace = isMoveInPlace(byId(doc, 's1'), { type: 'after', ref: byId(doc, 'em1') });

    // assert
    expect(inPlace).toBe(true);
  });

  test('before a delete marker that precedes the next element', () => {
    // arrange
    const marker = '<template id="m1" class="jsed-deleted jsed-ignore"></template>';
    const doc = makeRoot(frag(p({}, em({ id: 'em1' }, 'a'), marker, strong({ id: 's1' }, 'b'))));

    // act
    const inPlace = isMoveInPlace(byId(doc, 'em1'), { type: 'before', ref: byId(doc, 'm1') });

    // assert
    expect(inPlace).toBe(true);
  });

  test.each<[string, (last: HTMLElement, empty: HTMLElement) => MovePlacement]>([
    ['append to another empty parent', (_, empty) => ({ type: 'append', parent: empty })],
    [
      'after ANCHOR in another empty parent',
      (_, empty) => ({ type: 'after', ref: empty.firstElementChild as HTMLElement })
    ],
    ['after last child of another parent', (last) => ({ type: 'after', ref: last })]
  ])('%s is not in place', (_name, getPlacement) => {
    // arrange
    const doc = makeRoot(
      frag(p({}, em({ id: 'em1' }, 'a')), p({}, em({ id: 'em2' }, 'b')), p({ id: 'empty' }, a()))
    );
    const placement = getPlacement(byId(doc, 'em2'), byId(doc, 'empty'));

    // act
    const inPlace = isMoveInPlace(byId(doc, 'em1'), placement);

    // assert
    expect(inPlace).toBe(false);
  });
});

describe('moveElement', () => {
  test('IMPLICIT_LINE is refused', () => {
    // arrange
    const doc = makeRoot('<div id="d1">loose<p id="p1">a</p></div>');
    addImplicitLines(doc.root);
    const parent = byId(doc, 'd1');
    const line = parent.querySelector<HTMLElement>(`.${JSED_IMPLICIT_CLASS}`)!;

    // act
    const op = moveElement(line, { type: 'after', ref: byId(doc, 'p1') });

    // assert
    expect(op).toBeNull();
    expect(identifyChildren(parent)).toEqual(['[implicit-line]', '[element:p#p1]']);
  });

  test('past own trailing ANCHOR changes nothing', () => {
    // arrange
    const doc = makeRoot(frag(p({ id: 'p1' }, a(), em({ id: 'em1' }, 'a'), a())));
    const parent = byId(doc, 'p1');

    // act
    const op = moveElement(byId(doc, 'em1'), {
      type: 'after',
      ref: parent.lastElementChild as HTMLElement
    });

    // assert
    expect(op).toBeNull();
    expect(identifyChildren(parent)).toEqual(['[anchor]', '[element:em#em1]', '[anchor]']);
  });

  test('past an ANCHOR and another element moves', () => {
    // arrange
    const doc = makeRoot(
      frag(p({ id: 'p1' }, em({ id: 'em1' }, 'a'), a(), strong({ id: 's1' }, 'b'), a()))
    );

    // act
    const op = moveElement(byId(doc, 'em1'), { type: 'after', ref: byId(doc, 's1') });

    // assert
    expect(op).not.toBeNull();
    expect(identifyChildren(byId(doc, 'p1'))).toEqual([
      '[deleted-element]',
      '[anchor]',
      '[element:strong#s1]',
      '[element:em#em1]',
      '[anchor]'
    ]);
  });
});
