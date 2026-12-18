import { describe, expect, test } from 'vitest';
import { byId, em, frag, makeRoot, p, strong } from '../../../../test/util';
import { isMoveInPlace } from '../move';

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
});
