import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { Detokenizer } from '../Detokenizer.js';
import {
  buildParent,
  byId,
  em,
  frag,
  identifyChildren,
  inlineStyleHack,
  makeRoot,
  p,
  strong
} from '../../../test/util.js';
import { createAnchor } from '../anchor.js';
import { insertElementAfter } from '../focusable/insert.js';
import { moveElement } from '../focusable/move.js';
import { removeElement, undoRemoveElement } from '../focusable/remove.js';
import { removeSeparator } from '../space.js';
import { createToken, remove } from '../token.js';
import { tokenizeLineAt } from '../tokenize.js';

/** Clean up every recorded LINE. */
function park(detokenizer: Detokenizer, ...lines: HTMLElement[]) {
  for (const line of lines) detokenizer.recordTokenizedLine(line);
  while (detokenizer.cleanupOne(() => false));
}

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
      const detokenizer = new Detokenizer(doc.root, 1);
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
      const detokenizer = new Detokenizer(doc.root, 1);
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
      const detokenizer = new Detokenizer(doc.root, 1);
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
      const detokenizer = new Detokenizer(doc.root, 1);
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

  describe('park and restore', () => {
    test('restoreLine: same nodes across tombstone, DELETE_MARKER and ANCHOR', () => {
      // arrange
      const [foo, gone, bar, baz] = ['foo', 'gone', 'bar', 'baz'].map((text) => createToken(text));
      const [s1, s2, s3] = [' ', ' ', ' '].map((text) => document.createTextNode(text));
      const line = buildParent(foo, s1, gone, s2, bar, createAnchor(), s3, baz);
      document.body.replaceChildren(line);
      remove(gone, false);
      removeSeparator(s2);
      const before = Array.from(line.childNodes);
      const detokenizer = Detokenizer.createNull(document.body);
      park(detokenizer, line);

      // act
      detokenizer.restoreLine(line);

      // assert
      expect(before).toHaveLength(8);
      expect(Array.from(line.childNodes).every((node, i) => node === before[i])).toBe(true);
      expect(line.childNodes).toHaveLength(8);
      expect(detokenizer.getTokenizedLines()).toEqual([line]);
    });

    test('restoreTokens: one TOKEN restores its whole LINE, nested inlines included', () => {
      // arrange
      const doc = makeRoot(
        p({ id: 'p1' }, 'a b ', em(inlineStyleHack, 'c ', strong(inlineStyleHack, 'd e')), ' f')
      );
      const p1 = byId(doc, 'p1');
      tokenizeLineAt(p1);
      const tokens = Array.from(p1.querySelectorAll<HTMLElement>('.jsed-token'));
      const separators = tokens.map((token) => token.nextSibling);
      const detokenizer = Detokenizer.createNull(doc.root);
      park(detokenizer, p1);
      expect(p1.querySelector('.jsed-token')).toBeNull();

      // act
      const restored = detokenizer.restoreTokens([tokens[3]]);

      // assert
      expect(restored).toBe(true);
      const after = Array.from(p1.querySelectorAll<HTMLElement>('.jsed-token'));
      expect(after.map((token) => token.textContent)).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
      expect(after.every((token, i) => token === tokens[i])).toBe(true);
      expect(after.every((token, i) => token.nextSibling === separators[i])).toBe(true);
    });

    test('LINE parked twice: still restores the first nodes', () => {
      // arrange
      const foo = createToken('foo');
      const line = buildParent(foo);
      document.body.replaceChildren(line);
      const detokenizer = Detokenizer.createNull(document.body);
      park(detokenizer, line);
      park(detokenizer, line);

      // act
      const restored = detokenizer.restoreTokens([foo]);

      // assert
      expect(restored).toBe(true);
      expect(line.firstChild).toBe(foo);
    });

    test('text edited: visit keeps the edit, TOKEN stays stale', () => {
      // arrange
      const foo = createToken('foo');
      const line = buildParent(foo);
      document.body.replaceChildren(line);
      const detokenizer = Detokenizer.createNull(document.body);
      park(detokenizer, line);
      (line.firstChild as Text).data = 'edited';

      // act
      const visited = detokenizer.restoreLine(line);
      const restored = detokenizer.restoreTokens([foo]);

      // assert
      expect(visited).toEqual([]);
      expect(restored).toBe(false);
      expect(identifyChildren(line)).toEqual(['[nodeType=3:"edited"]']);
    });

    test.each([
      ['Text node', (line: HTMLElement) => line.firstChild!.remove()],
      ['LINE', (line: HTMLElement) => line.remove()],
      [
        'Text node, to a foreign fragment,',
        (line: HTMLElement) => document.createDocumentFragment().append(line.firstChild!)
      ],
      ['LINE, to a foreign fragment,', (line: HTMLElement) => new DocumentFragment().append(line)],
      [
        'LINE, after jsed removed and restored it,',
        (line: HTMLElement) => {
          undoRemoveElement(removeElement(line)!);
          line.remove();
        }
      ],
      [
        'LINE, after jsed moved it,',
        (line: HTMLElement) => {
          const other = buildParent();
          line.before(other);
          moveElement(line, { type: 'before', ref: other });
          line.remove();
        }
      ],
      [
        'LINE, after jsed removed and inserted it,',
        (line: HTMLElement) => {
          const other = buildParent();
          line.before(other);
          removeElement(line);
          insertElementAfter(line, other);
          line.remove();
        }
      ]
    ])('%s removed: TOKEN is stale', (_, removeNode) => {
      // arrange
      const foo = createToken('foo');
      const line = buildParent(foo);
      document.body.replaceChildren(line);
      const detokenizer = Detokenizer.createNull(document.body);
      park(detokenizer, line);
      removeNode(line);

      // act
      const restored = detokenizer.restoreTokens([foo]);

      // assert
      expect(restored).toBe(false);
      expect(foo.parentNode).toBeNull();
    });

    test.each([
      ['Text node', (line: HTMLElement) => line.firstChild!],
      ['LINE', (line: HTMLElement) => line]
    ])('%s moved outside the root: TOKEN is stale', (_, pick) => {
      // arrange
      const foo = createToken('foo');
      const line = buildParent(foo);
      const [root, outside] = [buildParent(line), buildParent()];
      document.body.replaceChildren(root, outside);
      const detokenizer = Detokenizer.createNull(root);
      park(detokenizer, line);
      outside.append(pick(line));
      const before = outside.innerHTML;

      // act
      const restored = detokenizer.restoreTokens([foo]);

      // assert
      expect(restored).toBe(false);
      expect(outside.innerHTML).toBe(before);
    });

    test('tokenized LINE moved outside the root: cleanup drops it unchanged', () => {
      // arrange
      const line = buildParent(createToken('foo'));
      const [root, outside] = [buildParent(line), buildParent()];
      document.body.replaceChildren(root, outside);
      const detokenizer = Detokenizer.createNull(root);
      detokenizer.recordTokenizedLine(line);
      outside.append(line);
      const before = outside.innerHTML;

      // act
      detokenizer.cleanupOne(() => false);

      // assert
      expect(outside.innerHTML).toBe(before);
      expect(detokenizer.getTokenizedLines()).toEqual([]);
    });

    test('TOKEN moved outside the root: its new LINE is not tracked', () => {
      // arrange
      const foo = createToken('foo');
      const [root, outside] = [buildParent(), buildParent(foo)];
      document.body.replaceChildren(root, outside);
      const detokenizer = Detokenizer.createNull(root);

      // act
      detokenizer.restoreLinesOf([foo]);

      // assert
      expect(detokenizer.getTokenizedLines()).toEqual([]);
    });

    test('LINE inside an element jsed removed: restores the same node', () => {
      // arrange
      const foo = createToken('foo');
      const line = buildParent(foo);
      const outer = buildParent(line);
      document.body.replaceChildren(outer);
      const detokenizer = Detokenizer.createNull(document.body);
      park(detokenizer, line);
      removeElement(outer);

      // act
      const restored = detokenizer.restoreTokens([foo]);

      // assert
      expect(restored).toBe(true);
      expect(line.firstChild).toBe(foo);
    });

    test('one stale run: restores none', () => {
      // arrange
      const [foo, bar] = [createToken('foo'), createToken('bar')];
      const [line1, line2] = [buildParent(foo), buildParent(bar)];
      document.body.replaceChildren(line1, line2);
      const detokenizer = Detokenizer.createNull(document.body);
      park(detokenizer, line1, line2);
      (line2.firstChild as Text).data = 'edited';

      // act
      const restored = detokenizer.restoreTokens([foo, bar]);

      // assert
      expect(restored).toBe(false);
      expect(identifyChildren(line1)).toEqual(['[nodeType=3:"foo"]']);
      expect(identifyChildren(line2)).toEqual(['[nodeType=3:"edited"]']);
    });
  });
});
