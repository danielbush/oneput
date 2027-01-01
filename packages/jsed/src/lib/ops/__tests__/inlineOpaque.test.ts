import { describe, expect, test } from 'vitest';
import {
  a,
  identifyChildren,
  img,
  inlineStyleHackVal,
  makeRawRoot,
  p,
  s,
  span,
  t
} from '../../../test/util.js';
import {
  redoRemoveInlineOpaque,
  removeInlineOpaque,
  undoRemoveInlineOpaque
} from '../inlineOpaque.js';

const inline = { style: inlineStyleHackVal };
const katex = span({ class: 'katex', ...inline }, 'x');
const image = img({ alt: 'i', ...inline });

describe('removeInlineOpaque', () => {
  test('repeated undo / redo', () => {
    // arrange
    const root = makeRawRoot(p(t('a'), s(), katex, s(), t('b')));
    const line = root.querySelector('p')!;
    const opaque = root.querySelector<HTMLElement>('.katex')!;
    const before = Array.from(line.childNodes);
    const op = removeInlineOpaque(opaque);
    const after = Array.from(line.childNodes);

    for (let i = 0; i < 3; i++) {
      // act
      undoRemoveInlineOpaque(op);

      // assert
      expect(Array.from(line.childNodes)).toEqual(before);

      // act
      redoRemoveInlineOpaque(op);

      // assert
      expect(Array.from(line.childNodes)).toEqual(after);
    }
  });

  test('same marker across redo', () => {
    // arrange
    const root = makeRawRoot(p(t('a'), image));
    const line = root.querySelector('p')!;
    const op = removeInlineOpaque(root.querySelector('img')!);
    const marker = op.deleted.marker;

    // act
    undoRemoveInlineOpaque(op);
    redoRemoveInlineOpaque(op);

    // assert
    expect(line.lastChild).toBe(marker);
  });

  test('no text left: new ANCHOR, same node across redo', () => {
    // arrange
    const root = makeRawRoot(p(katex));
    const line = root.querySelector('p')!;
    const op = removeInlineOpaque(root.querySelector<HTMLElement>('.katex')!);

    // act
    undoRemoveInlineOpaque(op);
    redoRemoveInlineOpaque(op);

    // assert
    expect(line.firstChild).toBe(op.anchor);
    expect(identifyChildren(line)).toEqual(['[anchor]', '[deleted-element]']);
  });

  test('anchorize off: no ANCHOR', () => {
    // arrange
    const root = makeRawRoot(p(katex));

    // act
    const op = removeInlineOpaque(root.querySelector<HTMLElement>('.katex')!, false);

    // assert
    expect(op.anchor).toBeUndefined();
    expect(identifyChildren(root.querySelector('p'))).toEqual(['[deleted-element]']);
  });

  test('existing ANCHORs: none added, both kept', () => {
    // arrange
    const root = makeRawRoot(p(a(), katex, a()));
    const line = root.querySelector('p')!;
    const before = Array.from(line.childNodes);

    // act
    const op = removeInlineOpaque(root.querySelector<HTMLElement>('.katex')!);

    // assert
    expect(op.anchor).toBeUndefined();
    expect(identifyChildren(line)).toEqual(['[anchor]', '[deleted-element]', '[anchor]']);

    // act
    undoRemoveInlineOpaque(op);

    // assert
    expect(Array.from(line.childNodes)).toEqual(before);
  });

  test('adjacent removals', () => {
    // arrange
    const root = makeRawRoot(p(t('a'), s(), image, s(), katex, s(), t('b')));
    const line = root.querySelector('p')!;
    const before = Array.from(line.childNodes);
    const first = removeInlineOpaque(root.querySelector('img')!);
    const second = removeInlineOpaque(root.querySelector<HTMLElement>('.katex')!);
    const after = Array.from(line.childNodes);

    // act
    undoRemoveInlineOpaque(second);
    undoRemoveInlineOpaque(first);

    // assert
    expect(Array.from(line.childNodes)).toEqual(before);

    // act
    redoRemoveInlineOpaque(first);
    redoRemoveInlineOpaque(second);

    // assert
    expect(Array.from(line.childNodes)).toEqual(after);
    expect(line.textContent).toBe('a b');
  });
});
