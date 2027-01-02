import { describe, expect, test } from 'vitest';
import { isDeletedElement, JSED_SELECTION_CLASS } from '../../core/taxonomy.js';
import {
  a,
  em,
  identifyChildren,
  img,
  inlineStyleHack,
  inlineStyleHackVal,
  makeRawRoot,
  p,
  s,
  sel,
  span,
  strong,
  t
} from '../../../test/util.js';
import {
  convertWrapper,
  getRemovalTargets,
  redoConvertWrapper,
  redoRemoveWrappers,
  removeSelectionWrappers,
  removeWrappers,
  undoConvertWrapper,
  undoRemoveWrappers
} from '../selection.js';
import { removeArtifacts } from '../document.js';

function getWrapper(root: HTMLElement): HTMLElement {
  return root.querySelector(`.${JSED_SELECTION_CLASS}`) as HTMLElement;
}

describe('getRemovalTargets', () => {
  test.each([
    ['TOKENs and ANCHORs', p(sel(t('a'), s(), a())), ['SPAN', 'SPAN']],
    ['void in a wrapper', p(sel(t('a'), '<br>')), ['SPAN', 'BR']],
    ['void between wrappers', p(sel(t('a')), '<br>', sel(t('b'))), ['SPAN', 'BR', 'SPAN']],
    ['void outside the wrappers', p('<br>', sel(t('a')), '<br>'), ['SPAN']]
  ])('%s', (_, html, expected) => {
    // arrange
    const root = makeRawRoot(html);
    const wrappers = Array.from(root.querySelectorAll<HTMLElement>(`.${JSED_SELECTION_CLASS}`));

    // act
    const targets = getRemovalTargets(wrappers);

    // assert
    expect(targets.map((el) => el.tagName)).toEqual(expected);
  });
});

describe('removeWrappers', () => {
  test('partially encloses an element content', () => {
    // arrange
    const root = makeRawRoot(
      p(
        em(
          inlineStyleHack,
          sel(t('a'), s()), //
          t('b')
        )
      )
    );
    const wrapper = getWrapper(root);

    // act
    const result = removeWrappers([wrapper], root);

    // assert
    expect(result.removedTokens).toHaveLength(1);
    expect(result.deletedElements).toHaveLength(0);
    expect(identifyChildren(root.querySelector('em'))).toEqual([
      'd("a")', //
      '[deleted-space]',
      'b'
    ]);
  });

  test('fully encloses an element content', () => {
    // arrange
    const root = makeRawRoot(
      p(
        em(
          inlineStyleHack,
          sel(t('a'), s(), t('b')) //
        ),
        s(),
        t('c')
      )
    );
    const wrapper = getWrapper(root);
    const p1 = root.querySelector('p')!;

    // act
    const result = removeWrappers([wrapper], p1);

    // assert
    expect(result.removedTokens).toHaveLength(2);
    expect(result.deletedElements).toHaveLength(1);
    expect(root.querySelector('em')).toBeNull();
    expect(identifyChildren(root.querySelector('p'))).toEqual([
      '[deleted-element]', //
      '[nodeType=3:" "]',
      'c'
    ]);
  });
});

describe("removeWrappers SEPARATOR's inside the selection", () => {
  test.each([
    ['flush after', p(sel(t('a'), s(), t('b')), t('.')), '.'],
    ['flush both sides', p(t('('), sel(t('a'), s(), t('b')), t(')')), '()'],
    ['wrapper holds the trailing one', p(sel(t('a'), s(), t('b'), s()), t('c')), 'c'],
    ['between words', p(t('x'), s(), sel(t('a'), s(), t('b'), s()), t('c')), 'x c']
  ])('%s', (_, html, expected) => {
    // arrange
    const root = makeRawRoot(html);
    const wrapper = getWrapper(root);
    const text = root.textContent;
    const live = () => {
      const clone = root.cloneNode(true) as HTMLElement;
      removeArtifacts(clone);
      return clone.textContent;
    };

    // act
    const op = removeWrappers([wrapper]);

    // assert
    expect(live()).toBe(expected);

    // act
    undoRemoveWrappers(op);

    // assert
    expect(root.textContent).toBe(text);

    // act
    redoRemoveWrappers(op);

    // assert
    expect(live()).toBe(expected);
  });
});

describe('removeWrappers comments inside the selection', () => {
  test.each([
    ['after the space', 'a <!--c-->b'],
    ['before the space', 'a<!--c--> b'],
    ['between spaces', 'a <!--c--> b']
  ])('%s', (_, gap) => {
    // arrange
    const root = makeRawRoot(p(sel(t('a'), gap.slice(1, -1), t('b')), t('.')));
    const before = root.textContent;
    const live = () => {
      const clone = root.cloneNode(true) as HTMLElement;
      removeArtifacts(clone);
      return clone.textContent;
    };

    // act
    const op = removeWrappers([getWrapper(root)]);

    // assert
    expect(live()).toBe('.');
    expect(root.innerHTML).toContain('<!--c-->');

    // act
    undoRemoveWrappers(op);

    // assert
    expect(root.textContent).toBe(before);

    // act
    redoRemoveWrappers(op);

    // assert
    expect(live()).toBe('.');
  });
});

describe('undo / redo removeWrappers', () => {
  function snapshot(root: HTMLElement) {
    return { html: root.innerHTML, nodes: Array.from(root.querySelectorAll('*')) };
  }

  function expectSameNodes(actual: Element[], expected: Element[]) {
    expect(actual).toHaveLength(expected.length);
    expected.forEach((node, i) => expect(actual[i]).toBe(node));
  }

  test('partial content: first undo restores tokens, separator and anchors', () => {
    // arrange
    const root = makeRawRoot(p(em(inlineStyleHack, sel(t('a'), s()), t('b'))));
    const before = snapshot(root);
    const op = removeWrappers([getWrapper(root)], root);
    const after = snapshot(root);

    // act
    undoRemoveWrappers(op);
    const undone = snapshot(root);
    redoRemoveWrappers(op);
    const redone = snapshot(root);
    undoRemoveWrappers(op);
    const undoneAgain = snapshot(root);

    // assert
    expect(op.deletedElements).toHaveLength(0);
    expect(undone.html).toContain('>a</span> <');
    expect(undone.html).toContain('>b</span>');
    expectSameNodes(
      undone.nodes.filter(
        (n) => !n.classList.contains(JSED_SELECTION_CLASS) && !isDeletedElement(n)
      ),
      before.nodes.filter((n) => !n.classList.contains(JSED_SELECTION_CLASS))
    );
    expect(redone.html).toBe(after.html);
    expectSameNodes(redone.nodes, after.nodes);
    expect(undoneAgain.html).toBe(undone.html);
    expectSameNodes(undoneAgain.nodes, undone.nodes);
  });

  test('emptied em is deleted: element and anchor identity survive', () => {
    // arrange
    const root = makeRawRoot(p(em(inlineStyleHack, sel(t('a'), s(), t('b'))), s(), t('c')));
    const p1 = root.querySelector('p')!;
    const emEl = root.querySelector('em')!;
    const op = removeWrappers([getWrapper(root)], p1);
    const after = snapshot(root);

    // act
    undoRemoveWrappers(op);
    const undone = snapshot(root);
    redoRemoveWrappers(op);
    const redone = snapshot(root);
    undoRemoveWrappers(op);

    // assert
    expect(op.deletedElements).toHaveLength(1);
    expect(undone.nodes).toContain(emEl);
    expect(undone.html).toContain('>a</span> <');
    expect(redone.html).toBe(after.html);
    expectSameNodes(redone.nodes, after.nodes);
    expect(root.querySelector('em')).toBe(emEl);
  });

  test('multiple wrappers: undo-redo-undo keeps identity, no DOMException', () => {
    // arrange
    const root = makeRawRoot(p(sel(t('a')), em(inlineStyleHack, sel(t('b'))), sel(t('c')), t('d')));
    const wrappers = Array.from(root.querySelectorAll<HTMLElement>(`.${JSED_SELECTION_CLASS}`));
    const [a, b, c] = wrappers.map((w) => w.firstElementChild);
    const emEl = root.querySelector('em');
    const op = removeWrappers(wrappers, root);
    const after = snapshot(root);

    // act
    undoRemoveWrappers(op);
    const undone = snapshot(root);
    expect(undone.nodes).toContain(a);
    expect(undone.nodes).toContain(b);
    expect(undone.nodes).toContain(c);
    expect(root.querySelector('em')).toBe(emEl);
    redoRemoveWrappers(op);
    const redone = snapshot(root);
    undoRemoveWrappers(op);
    const undoneAgain = snapshot(root);

    // assert
    expect(root.querySelector(`.${JSED_SELECTION_CLASS}`)).toBeNull();
    expect(undone.html).toContain('>a</span>');
    expect(undone.html).toContain('>b</span>');
    expect(undone.html).toContain('>c</span>');
    expect(redone.html).toBe(after.html);
    expectSameNodes(redone.nodes, after.nodes);
    expect(undoneAgain.html).toBe(undone.html);
    expectSameNodes(undoneAgain.nodes, undone.nodes);
  });
});

describe('removeWrappers INLINE_OPAQUE and void elements', () => {
  const inline = { style: inlineStyleHackVal };
  const katex = span({ class: 'katex', ...inline }, 'x');
  const image = img({ alt: 'i', ...inline });

  test.each([
    ['img between words', p(t('x'), s(), sel(t('a'), s(), image, s(), t('b')), s(), t('y')), 'x y'],
    ['br between words', p(t('x'), s(), sel(t('a'), s(), '<br>', s(), t('b')), s(), t('y')), 'x y'],
    ['INLINE_OPAQUE between words', p(sel(t('a'), s(), katex, s(), t('b')), s(), t('y')), 'y'],
    ['img alone', p(t('x'), s(), sel(image), s(), t('y')), 'x y'],
    ['flush br', p(t('x'), sel('<br>'), t('y')), 'xy'],
    ['INLINE_OPAQUE first', p(t('x'), s(), sel(katex, s(), t('a')), s(), t('y')), 'x y'],
    ['INLINE_OPAQUE last', p(t('x'), s(), sel(t('a'), s(), katex), s(), t('y')), 'x y'],
    ['adjacent pair', p(t('x'), s(), sel(image, katex), s(), t('y')), 'x y'],
    ['ANCHORs around img', p(sel(a(), image, a()), t('y')), 'y']
  ])('%s', (_, html, expected) => {
    // arrange
    const root = makeRawRoot(html);
    const content = () => {
      const clone = root.cloneNode(true) as HTMLElement;
      removeArtifacts(clone);
      return {
        text: clone.textContent,
        opaques: clone.querySelectorAll('img, br, .katex').length
      };
    };
    const nodes = Array.from(root.querySelectorAll('img, br, .katex'));
    const text = root.textContent;

    // act
    const op = removeWrappers([getWrapper(root)]);

    // assert
    expect(content()).toEqual({ text: expected, opaques: 0 });

    // act
    undoRemoveWrappers(op);

    // assert
    expect(root.textContent).toBe(text);
    const restored = Array.from(root.querySelectorAll('img, br, .katex'));
    expect(restored).toHaveLength(nodes.length);
    restored.forEach((node, i) => expect(node).toBe(nodes[i]));

    // act
    redoRemoveWrappers(op);

    // assert
    expect(content()).toEqual({ text: expected, opaques: 0 });
  });

  test('img between two wrappers', () => {
    // arrange
    const root = makeRawRoot(
      p(sel(t('a'), s()), image, s(), em(inlineStyleHack, sel(t('b'))), s(), t('c'))
    );
    const wrappers = Array.from(root.querySelectorAll<HTMLElement>(`.${JSED_SELECTION_CLASS}`));
    const original = root.querySelector('img')!;

    // act
    const op = removeWrappers(wrappers, root);

    // assert
    expect(root.querySelector('img')).toBeNull();

    // act
    undoRemoveWrappers(op);

    // assert
    expect(root.querySelector('img')).toBe(original);
    expect(root.textContent).toBe('a  b c');

    // act
    redoRemoveWrappers(op);

    // assert
    expect(root.querySelector('img')).toBeNull();
  });
});

describe('removeWrappers markers', () => {
  test('seeded from what was removed, not the parent', () => {
    // arrange
    const root = makeRawRoot(p(t('x'), s(), sel(t('a'), s(), t('b')), s(), t('d')));

    // act
    const op = removeWrappers([getWrapper(root)], root);

    // assert
    expect([op.firstMarker?.textContent, op.lastMarker?.textContent]).toEqual(['a', 'b']);
  });

  test('a removed void leaves its DELETE_MARKER', () => {
    // arrange
    const root = makeRawRoot(p(t('x'), sel('<br>'), t('d')));

    // act
    const op = removeWrappers([getWrapper(root)], root);

    // assert
    const marker = op.removedInlineOpaques[0].deleted.marker;
    expect([op.firstMarker, op.lastMarker]).toEqual([marker, marker]);
  });

  test('nested deletions: markers resolve to the surviving outermost marker', () => {
    // arrange
    const root = makeRawRoot(
      p(
        t('x'),
        s(),
        strong(em(inlineStyleHack, sel(t('a'))), em(inlineStyleHack, sel(t('b')))),
        s(),
        t('d')
      )
    );
    const wrappers = Array.from(root.querySelectorAll<HTMLElement>(`.${JSED_SELECTION_CLASS}`));

    // act
    const op = removeWrappers(wrappers, root);

    // assert
    expect(root.contains(op.firstMarker)).toBe(true);
    expect(root.contains(op.lastMarker)).toBe(true);
  });
});

describe('removeSelectionWrappers', () => {
  test('unwraps the selection span and keeps its content in place', () => {
    // arrange
    const root = makeRawRoot(
      p(
        t('before'),
        s(),
        sel(t('selected')), //
        s(),
        t('after')
      )
    );

    // act
    removeSelectionWrappers(root);

    // assert
    expect(root.querySelector(`.${JSED_SELECTION_CLASS}`)).toBeNull();
    expect(root.querySelector('p')?.textContent).toBe('before selected after');
  });
});

describe('convertWrapper', () => {
  test('multiple children', () => {
    // arrange
    const root = makeRawRoot(
      p(
        t('before'), //
        s(),
        sel(t('x'), s(), t('y')),
        s(),
        t('after')
      )
    );
    const parent = root.querySelector('p')!;
    const wrapper = getWrapper(root);

    // act
    const op = convertWrapper(wrapper, 'em')!;

    // assert
    expect(op).toMatchObject({ action: 'convert-wrapper', tagName: 'em' });
    expect(root.querySelector(`.${JSED_SELECTION_CLASS}`)).toBeNull();
    expect(identifyChildren(parent)).toEqual([
      'before',
      '[nodeType=3:" "]',
      '[element:em]',
      '[nodeType=3:" "]',
      'after'
    ]);
    expect(identifyChildren(op.container)).toEqual(['x', '[nodeType=3:" "]', 'y']);
  });

  test('single child', () => {
    // arrange
    const root = makeRawRoot(
      p(
        t('before'), //
        s(),
        sel(t('x'))
      )
    );
    const parent = root.querySelector('p')!;
    const wrapper = getWrapper(root);

    // act
    const op = convertWrapper(wrapper, 'strong')!;

    // assert
    expect(identifyChildren(parent)).toEqual([
      'before', //
      '[nodeType=3:" "]',
      '[element:strong]'
    ]);
    expect(identifyChildren(op.container)).toEqual(['x']);
  });

  test('undo - multiple children', () => {
    // arrange
    const root = makeRawRoot(
      p(
        t('before'), //
        s(),
        sel(t('x'), s(), t('y')),
        s(),
        t('after')
      )
    );
    const parent = root.querySelector('p')!;
    const op = convertWrapper(getWrapper(root), 'em')!;

    // act
    undoConvertWrapper(op);

    // assert
    expect(root.querySelector('em')).toBeNull();
    expect(root.querySelector(`.${JSED_SELECTION_CLASS}`)).toBeNull();
    expect(identifyChildren(parent)).toEqual([
      'before',
      '[nodeType=3:" "]',
      '[deleted-element]', // marker holding the container's slot
      'x',
      '[nodeType=3:" "]',
      'y',
      '[nodeType=3:" "]',
      'after'
    ]);
  });

  test('redo - multiple children', () => {
    // arrange
    const root = makeRawRoot(
      p(
        t('before'), //
        s(),
        sel(t('x'), s(), t('y')),
        s(),
        t('after')
      )
    );
    const parent = root.querySelector('p')!;
    const op = convertWrapper(getWrapper(root), 'em')!;
    undoConvertWrapper(op);

    // act
    redoConvertWrapper(op);

    // assert
    expect(identifyChildren(parent)).toEqual([
      'before',
      '[nodeType=3:" "]',
      '[element:em]',
      '[nodeType=3:" "]',
      'after'
    ]);
    expect(identifyChildren(op.container)).toEqual(['x', '[nodeType=3:" "]', 'y']);
  });

  test('undo / redo / undo round trip', () => {
    // arrange
    const root = makeRawRoot(
      p(
        t('before'), //
        s(),
        sel(t('x'), s(), t('y'))
      )
    );
    const parent = root.querySelector('p')!;
    const op = convertWrapper(getWrapper(root), 'em')!;
    const converted = identifyChildren(parent);

    // act
    undoConvertWrapper(op);
    redoConvertWrapper(op);

    // assert
    expect(identifyChildren(parent)).toEqual(converted);

    // act
    undoConvertWrapper(op);

    // assert
    expect(identifyChildren(parent)).toEqual([
      'before',
      '[nodeType=3:" "]',
      '[deleted-element]', // marker holding the container's slot
      'x',
      '[nodeType=3:" "]',
      'y'
    ]);
  });

  test('empty WRAPPER', () => {
    // arrange
    const root = makeRawRoot(
      p(
        t('before'), //
        s(),
        sel()
      )
    );
    const parent = root.querySelector('p')!;
    const op = convertWrapper(getWrapper(root), 'em')!;
    undoConvertWrapper(op);

    // act
    redoConvertWrapper(op);

    // assert
    expect(identifyChildren(parent)).toEqual([
      'before', //
      '[nodeType=3:" "]',
      '[element:em]'
    ]);
  });
});
