import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { Detokenizer } from '../Detokenizer.js';
import { byId, frag, makeRoot, p } from '../../../test/util.js';

describe('Detokenizer', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  describe('scheduleCleanup', () => {
    test('over limit, all LINEs kept: stops after one pass', () => {
      // arrange
      const doc = makeRoot(frag(p({ id: 'p1' }, 'aaa'), p({ id: 'p2' }, 'bbb')));
      const p1 = byId(doc, 'p1');
      const p2 = byId(doc, 'p2');
      const detokenizer = new Detokenizer(1);
      detokenizer.recordTokenizedLine(p1);
      detokenizer.recordTokenizedLine(p2);

      // act
      detokenizer.scheduleCleanup(() => true);
      vi.advanceTimersToNextTimer();

      // assert
      expect(vi.getTimerCount()).toBe(0);
      expect(detokenizer.getTokenizedLines()).toEqual([p1, p2]);
    });

    test('over limit, no LINEs kept: reschedules until limit is met', () => {
      // arrange
      const doc = makeRoot(
        frag(p({ id: 'p1' }, 'aaa'), p({ id: 'p2' }, 'bbb'), p({ id: 'p3' }, 'ccc'))
      );
      const p1 = byId(doc, 'p1');
      const p2 = byId(doc, 'p2');
      const p3 = byId(doc, 'p3');
      const detokenizer = new Detokenizer(1);
      detokenizer.recordTokenizedLine(p1);
      detokenizer.recordTokenizedLine(p2);
      detokenizer.recordTokenizedLine(p3);

      // act
      detokenizer.scheduleCleanup(() => false);
      vi.advanceTimersToNextTimer();
      vi.advanceTimersToNextTimer();

      // assert
      expect(vi.getTimerCount()).toBe(0);
      expect(detokenizer.getTokenizedLines()).toEqual([p3]);
    });

    test('over limit, some LINEs kept: cleans the rest then stops', () => {
      // arrange
      const doc = makeRoot(
        frag(
          p({ id: 'p1' }, 'aaa'),
          p({ id: 'p2' }, 'bbb'),
          p({ id: 'p3' }, 'ccc'),
          p({ id: 'p4' }, 'ddd')
        )
      );
      const p1 = byId(doc, 'p1');
      const p2 = byId(doc, 'p2');
      const p3 = byId(doc, 'p3');
      const p4 = byId(doc, 'p4');
      const detokenizer = new Detokenizer(1);
      detokenizer.recordTokenizedLine(p1);
      detokenizer.recordTokenizedLine(p2);
      detokenizer.recordTokenizedLine(p3);
      detokenizer.recordTokenizedLine(p4);

      // act
      detokenizer.scheduleCleanup((line) => line === p2 || line === p4);
      vi.advanceTimersToNextTimer();
      vi.advanceTimersToNextTimer();
      vi.advanceTimersToNextTimer();

      // assert
      expect(vi.getTimerCount()).toBe(0);
      expect(detokenizer.getTokenizedLines()).toEqual([p2, p4]);
    });

    test('kept LINEs released: next schedule cleans them', () => {
      // arrange
      const doc = makeRoot(frag(p({ id: 'p1' }, 'aaa'), p({ id: 'p2' }, 'bbb')));
      const p1 = byId(doc, 'p1');
      const p2 = byId(doc, 'p2');
      const detokenizer = new Detokenizer(1);
      detokenizer.recordTokenizedLine(p1);
      detokenizer.recordTokenizedLine(p2);
      detokenizer.scheduleCleanup(() => true);
      vi.advanceTimersToNextTimer();

      // act
      detokenizer.scheduleCleanup(() => false);
      vi.advanceTimersToNextTimer();

      // assert
      expect(vi.getTimerCount()).toBe(0);
      expect(detokenizer.getTokenizedLines()).toEqual([p2]);
    });
  });
});
