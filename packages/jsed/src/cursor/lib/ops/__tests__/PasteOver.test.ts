import { afterAll, beforeAll, describe, expect, onTestFinished, test } from 'vitest';
import type { EditorState } from '../../../../editor/index.js';
import { EditorEventsEmitter } from '../../../../editor/index.js';
import type { JsedDocument } from '../../../../JsedDocument.js';
import { removeArtifacts } from '../../../../lib/ops/document.js';
import { Tokenizer } from '../../../../lib/ops/Tokenizer.js';
import { UndoRecorder } from '../../../../undo/index.js';
import { buildParent, byId, findTokenByText, makeRoot } from '../../../../test/util.js';
import { CursorState } from '../../CursorState.js';
import { PasteOver } from '../PasteOver.js';

function addStyle(css: string): HTMLStyleElement {
  const style = document.createElement('style');
  style.textContent = css;
  document.head.append(style);
  return style;
}

function useStyle(css: string): void {
  const style = addStyle(css);
  onTestFinished(() => style.remove());
}

let inlineStyle: HTMLStyleElement;
beforeAll(() => {
  inlineStyle = addStyle('a, em, strong { display: inline; }');
});
afterAll(() => inlineStyle.remove());

/** A tokenized document with the CURSOR on `seat`. */
function setup(html: string, seat: string, onCursorChange: () => void = () => {}) {
  const doc = makeRoot(html);
  const tokenizer = Tokenizer.createNull(doc.root);
  for (const line of doc.root.querySelectorAll<HTMLElement>('p')) tokenizer.tokenizeLineAt(line);
  const state = new CursorState(
    findTokenByText(doc.root, seat),
    doc,
    tokenizer,
    UndoRecorder.createNull(),
    onCursorChange,
    () => {},
    EditorEventsEmitter.create()
  );
  const editorState = {
    cursor: state,
    seat: (target: HTMLElement) => state.place(target)
  } as unknown as EditorState;
  // Give the first seat its focus class, as the facade does.
  state.reload();
  return { doc, state, editorState };
}

const text = (value: string) => buildParent(document.createTextNode(value));

/** Content holding an OPAQUE, around `children`. */
function opaque(...children: Node[]): HTMLElement {
  const el = document.createElement('span');
  el.className = 'jsed-opaque';
  el.append(...children);
  return buildParent(el);
}

/** The authored HTML of `#to`. */
function html(doc: JsedDocument): string {
  const clone = byId(doc, 'to').cloneNode(true) as HTMLElement;
  removeArtifacts(clone);
  return clone.innerHTML.replace(/ class=""/g, '');
}

describe('PasteOver.run', () => {
  test.each([
    ['a', 'X b c'],
    ['b', 'a X c'],
    ['c', 'a b X']
  ])('over TOKEN "%s"', (seat, expected) => {
    // arrange
    const { doc, state, editorState } = setup('<p id="to">a b c</p>', seat);
    const original = state.getPlace();

    // act
    const record = PasteOver.run(state, text('X'))!;
    const pasted = state.getPlace();

    // assert
    expect(html(doc)).toBe(expected);
    expect(pasted.textContent).toBe('X');

    // act
    record.undo(editorState);

    // assert
    expect(html(doc)).toBe('a b c');
    expect(state.getPlace()).toBe(original);

    // act
    record.redo(editorState);

    // assert
    expect(html(doc)).toBe(expected);
    expect(state.getPlace()).toBe(pasted);
  });

  test.each([
    ['forward', 'a b c d', 'b', 'extendNext', 'a X d', 'b'],
    ['backward', 'a b c d', 'c', 'extendPrevious', 'a X d', 'b'],
    ['front inside <em>', '<em>a b</em> c d', 'b', 'extendNext', '<em>a X</em> d', 'b'],
    ['back inside <em>', 'a <em>b c</em> d', 'a', 'extendNext', 'X <em>c</em> d', 'a']
  ] as const)('over SELECTION: %s', (_, authored, seat, extend, expected, front) => {
    // arrange
    const { doc, state, editorState } = setup(`<p id="to">${authored}</p>`, seat);
    state.startSelection()[extend]();
    const frontToken = findTokenByText(doc.root, front);

    // act
    const record = PasteOver.run(state, text('X'))!;

    // assert
    expect(html(doc)).toBe(expected);

    // act
    record.undo(editorState);

    // assert
    expect(html(doc)).toBe(authored);
    expect(state.getPlace()).toBe(frontToken);

    // act
    record.redo(editorState);

    // assert
    expect(html(doc)).toBe(expected);
  });

  test('over a cross-LINE SELECTION', () => {
    // arrange
    const authored = '<p>a b</p><p>c d</p>';
    const { doc, state, editorState } = setup(`<div id="to">${authored}</div>`, 'b');
    state.startSelection().extendNext();
    const front = findTokenByText(doc.root, 'b');

    // act
    const record = PasteOver.run(state, text('X'))!;

    // assert
    expect(html(doc)).toBe('<p>a X</p><p>d</p>');

    // act
    record.undo(editorState);

    // assert
    expect(html(doc)).toBe(authored);
    expect(state.getPlace()).toBe(front);

    // act
    record.redo(editorState);

    // assert
    expect(html(doc)).toBe('<p>a X</p><p>d</p>');
  });

  test.each([
    ['&nbsp;', 'a b&nbsp;c', 'a X&nbsp;c'],
    ['tab', 'a b\tc', 'a X\tc'],
    ['spaces', 'a b   c', 'a X   c']
  ])('authored SEPARATOR kept: %s', (_, authored, expected) => {
    // arrange
    const { doc, state, editorState } = setup(`<p id="to">${authored}</p>`, 'b');

    // act
    const record = PasteOver.run(state, text('X'))!;

    // assert
    expect(html(doc)).toBe(expected);

    // act
    record.undo(editorState);

    // assert
    expect(html(doc)).toBe(authored);
  });

  test('over an INLINE_OPAQUE that CSS matches by its parent', () => {
    // arrange: inside a SELECTION_WRAPPER the OPAQUE is no longer inline
    useStyle('p > .jsed-opaque { display: inline; }');
    const authored = 'a <span class="jsed-opaque">o</span> b';
    const { doc, state, editorState } = setup(`<p id="to">${authored}</p>`, 'a');
    state.ops.moveNext();

    // act
    const record = PasteOver.run(state, text('X'))!;

    // assert
    expect(html(doc)).toBe('a X b');

    // act
    record.undo(editorState);

    // assert
    expect(html(doc)).toBe(authored);

    // act
    record.redo(editorState);

    // assert
    expect(html(doc)).toBe('a X b');
  });

  test('conform refusal keeps the SELECTION', () => {
    // arrange
    const { doc, state } = setup('<p id="to"><a href="#y">a b</a></p>', 'a');
    state.startSelection().extendNext();
    const selection = state.getSelection();
    const before = byId(doc, 'to').innerHTML;

    // act
    const link = document.createElement('a');
    link.textContent = 'X';
    const record = PasteOver.run(state, opaque(link));

    // assert
    expect(record).toBeUndefined();
    expect(state.getSelection()).toBe(selection);
    expect(byId(doc, 'to').innerHTML).toBe(before);
  });

  test.each([
    // A block OPAQUE is never a LINE_SIBLING.
    ['always block', '.jsed-opaque { display: block; }'],
    // It stops being one only when normalizing adds an ANCHOR after the delete.
    ['block once normalized', '.jsed-anchor-token + .jsed-opaque { display: block; }']
  ])('no LINE_SIBLING to land on: %s', (_, css) => {
    // arrange
    useStyle(`.jsed-opaque { display: inline; } ${css}`);
    const content = opaque();

    for (const select of [false, true]) {
      // happy-dom keeps a computed style after a sibling is inserted, unlike a browser. Touch the
      // OPAQUE when the delete moves the CURSOR, so that its style is read again.
      const { doc, state } = setup('<p id="to">a b</p>', 'a', () =>
        document.querySelector('#to .jsed-opaque')?.toggleAttribute('data-restyle')
      );
      if (select) state.startSelection().extendNext();
      const seat = state.getPlace();
      const selection = state.getSelection();
      const before = byId(doc, 'to').innerHTML;

      // act
      const record = PasteOver.run(state, content);

      // assert
      expect(record).toBeUndefined();
      expect(state.getPlace()).toBe(seat);
      expect(state.getSelection()).toBe(selection);
      expect(byId(doc, 'to').innerHTML).toBe(before);
    }
  });
});
