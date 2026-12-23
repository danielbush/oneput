import { Controller } from '@oneput/oneput';
import { describe, expect, test } from 'vitest';
import type { EditorState } from '../../../../editor/index.js';
import type { JsedDocument } from '../../../../JsedDocument.js';
import { Editor } from '../../../../editor/Editor.js';
import { EditorState as EditorStateImpl } from '../../../../editor/lib/EditorState.js';
import { removeArtifacts } from '../../../../lib/ops/document.js';
import { isAnchor, JSED_ANCHOR_CLASS, JSED_TOKEN_CLASS } from '../../../../lib/core/taxonomy.js';
import { Tokenizer } from '../../../../lib/ops/Tokenizer.js';
import { getValue } from '../../../../lib/ops/token.js';
import { EditorEventsEmitter } from '../../../../editor/index.js';
import { UndoRecorder } from '../../../../undo/index.js';
import {
  a,
  byId,
  em,
  identify,
  identifyChildren,
  inlineStyleHackVal,
  makeRoot,
  p,
  s,
  t
} from '../../../../test/util.js';
import { CursorState } from '../../CursorState.js';
import { DeleteAtCursor } from '../DeleteAtCursor.js';

function createState(doc: JsedDocument, seat: HTMLElement) {
  return new CursorState(
    seat,
    doc,
    Tokenizer.createNull(doc.root),
    UndoRecorder.createNull(),
    () => {},
    () => {},
    EditorEventsEmitter.create()
  );
}

function editorState(cursor: CursorState): EditorState {
  return { cursor, seat: (target: HTMLElement) => cursor.place(target) } as unknown as EditorState;
}

function tokens(doc: JsedDocument): HTMLElement[] {
  return Array.from(
    doc.root.querySelectorAll(`.${JSED_TOKEN_CLASS}, .${JSED_ANCHOR_CLASS}`)
  ) as HTMLElement[];
}

describe('DeleteAtCursor.run', () => {
  test(`delete TOKEN - first of several TOKEN's`, () => {
    // arrange
    const doc = makeRoot(p({ id: 'p1' }, t('hello'), s(), t('world'), s(), t('foo')));
    const hello = tokens(doc)[0];
    const state = createState(doc, hello);

    // act
    const record = DeleteAtCursor.run(state)!;

    // assert
    expect(getValue(state.getPlace())).toBe('world');
    expect(identifyChildren(byId(doc, 'p1'))).toEqual([
      'd("hello")',
      '[deleted-space]',
      'world',
      '[nodeType=3:" "]',
      'foo'
    ]);

    // act
    record.undo(editorState(state));

    // assert
    expect(getValue(state.getPlace())).toBe('hello');
    expect(identifyChildren(byId(doc, 'p1'))).toEqual([
      'hello',
      '[nodeType=3:" "]',
      'world',
      '[nodeType=3:" "]',
      'foo'
    ]);

    // act
    record.redo(editorState(state));

    // assert
    expect(getValue(state.getPlace())).toBe('world');
    expect(identifyChildren(byId(doc, 'p1'))).toEqual([
      'd("hello")',
      '[deleted-space]',
      'world',
      '[nodeType=3:" "]',
      'foo'
    ]);
  });

  test('delete TOKEN - last in document root', () => {
    // arrange
    const doc = makeRoot(t('aaa'));
    const aaa = tokens(doc)[0];
    const state = createState(doc, aaa);

    // act
    const record = DeleteAtCursor.run(state)!;

    // assert
    expect(isAnchor(state.getPlace())).toBe(true);
    expect(identifyChildren(doc.root)).toEqual(['[anchor]', 'd("aaa")']);

    // act
    record.undo(editorState(state));

    // assert
    expect(getValue(state.getPlace())).toBe('aaa');
    expect(identifyChildren(doc.root)).toEqual(['aaa']);

    // act
    record.redo(editorState(state));

    // assert
    expect(isAnchor(state.getPlace())).toBe(true);
    expect(identifyChildren(doc.root)).toEqual(['[anchor]', 'd("aaa")']);
  });

  test('delete TOKEN - after OPAQUE / with next TOKEN', () => {
    // arrange
    const doc = makeRoot(
      p(
        t('aaa'),
        s(),
        '<span class="katex" style="display:inline;">x²</span>',
        s(),
        t('bbb'),
        s(),
        t('ccc')
      )
    );
    const bbb = tokens(doc)[1];
    const state = createState(doc, bbb);

    // act
    const record = DeleteAtCursor.run(state)!;

    // assert
    expect(identify(state.getPlace())).toBe('[opaque:span]');
    expect(identifyChildren(doc.root.firstChild)).toEqual([
      'aaa',
      '[nodeType=3:" "]',
      '[opaque:span]',
      '[nodeType=3:" "]',
      'd("bbb")',
      '[deleted-space]',
      'ccc'
    ]);

    // act
    record.undo(editorState(state));

    // assert
    expect(identify(state.getPlace())).toBe('bbb');
    expect(identifyChildren(doc.root.firstChild)).toEqual([
      'aaa',
      '[nodeType=3:" "]',
      '[opaque:span]',
      '[nodeType=3:" "]',
      'bbb',
      '[nodeType=3:" "]',
      'ccc'
    ]);

    // act
    record.redo(editorState(state));

    // assert
    expect(identify(state.getPlace())).toBe('[opaque:span]');
    expect(identifyChildren(doc.root.firstChild)).toEqual([
      'aaa',
      '[nodeType=3:" "]',
      '[opaque:span]',
      '[nodeType=3:" "]',
      'd("bbb")',
      '[deleted-space]',
      'ccc'
    ]);
  });

  test('delete TOKEN - after OPAQUE / last', () => {
    // arrange
    const doc = makeRoot(
      p(t('aaa'), s(), '<span class="katex" style="display:inline;">x²</span>', s(), t('bbb'))
    );
    const bbb = tokens(doc)[1];
    const state = createState(doc, bbb);

    // act
    const record = DeleteAtCursor.run(state)!;

    // assert
    expect(identify(state.getPlace())).toBe('[anchor]');
    expect(identify(state.getPlace().nextSibling)).toBe('d("bbb")');

    // act
    record.undo(editorState(state));

    // assert
    expect(identify(state.getPlace())).toBe('bbb');

    // act
    record.redo(editorState(state));

    // assert
    expect(identify(state.getPlace())).toBe('[anchor]');
    expect(identify(state.getPlace().nextSibling)).toBe('d("bbb")');
  });

  test('delete TOKEN - last in LINE', () => {
    // arrange
    const doc = makeRoot(
      p(
        { id: 'p1' },
        t('aaa'),
        s(),
        em({ id: 'em1', style: inlineStyleHackVal }, a()),
        s(),
        t('ccc')
      )
    );
    const anchor = tokens(doc)[1];
    const state = createState(doc, anchor);

    // act
    const record = DeleteAtCursor.run(state)!;

    // assert
    expect(identify(state.getPlace())).toBe('aaa');
    expect(identifyChildren(byId(doc, 'p1'))).toEqual([
      'aaa',
      '[nodeType=3:" "]',
      '[deleted-element]',
      '[nodeType=3:" "]',
      'ccc'
    ]);

    // act
    record.undo(editorState(state));

    // assert
    expect(identify(state.getPlace())).toBe('[anchor]');
    expect(identifyChildren(byId(doc, 'p1'))).toEqual([
      'aaa',
      '[nodeType=3:" "]',
      '[element:em#em1]',
      '[nodeType=3:" "]',
      'ccc'
    ]);

    // act
    record.redo(editorState(state));

    // assert
    expect(identify(state.getPlace())).toBe('aaa');
    expect(identifyChildren(byId(doc, 'p1'))).toEqual([
      'aaa',
      '[nodeType=3:" "]',
      '[deleted-element]',
      '[nodeType=3:" "]',
      'ccc'
    ]);
  });

  test('delete ANCHOR - only text in doc', () => {
    // arrange
    const doc = makeRoot(a());
    const anchor = tokens(doc)[0];
    const state = createState(doc, anchor);

    // act
    const record = DeleteAtCursor.run(state);

    // assert
    expect(record).toBeUndefined();
    expect(state.getPlace()).toBe(doc.root.firstChild);
    expect(identifyChildren(doc.root)).toEqual(['[anchor]']);
  });

  test('delete OPAQUE - no-op', () => {
    // arrange
    const doc = makeRoot(
      p(t('aaa'), s(), '<span class="katex" style="display:inline;">x²</span>', s(), t('bbb'))
    );
    const opaque = doc.root.querySelector('.katex') as HTMLElement;
    const state = createState(doc, opaque);

    // act
    const record = DeleteAtCursor.run(state);

    // assert
    expect(record).toBeUndefined();
    expect(identify(state.getPlace())).toBe('[opaque:span]');
  });
});

describe('DeleteAtCursor beside an INLINE_FLOW', () => {
  test.each([
    ['after it', '<p>one <em>two</em> three four</p>', 2, 'one two four'],
    ['before it', '<p>one two <em>three</em> four</p>', 1, 'one three four']
  ])('%s keeps the spaces', (_, html, moves, expected) => {
    // arrange
    const doc = makeRoot(html.replace('<em>', `<em style="${inlineStyleHackVal}">`));
    const editor = new Editor(
      EditorStateImpl.createNull({ document: doc, userInput: Controller.createNull().input })
    );
    editor.start();
    editor.handleEnter();
    for (let i = 0; i < moves; i++) editor.getCursor()!.moveNext();
    const text = () => {
      const clone = doc.root.cloneNode(true) as HTMLElement;
      removeArtifacts(clone);
      return clone.textContent;
    };
    const before = text();

    // act
    editor.getCursor()!.delete();

    // assert
    expect(text()).toBe(expected);

    // act
    editor.undo();

    // assert
    expect(text()).toBe(before);

    // act
    editor.redo();

    // assert
    expect(text()).toBe(expected);
  });
});
