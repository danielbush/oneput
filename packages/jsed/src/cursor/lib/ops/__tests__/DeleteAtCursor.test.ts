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
  img,
  inlineStyleHackVal,
  makeRoot,
  p,
  s,
  t
} from '../../../../test/util.js';
import { CursorState } from '../../CursorState.js';
import { DeleteAtCursor } from '../DeleteAtCursor.js';
import { ReplaceWithText } from '../ReplaceWithText.js';

const katex = '<span class="katex" style="display:inline;">x²</span>';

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
    expect(identifyChildren(doc.root)).toEqual(['[deleted-element]', 'aaa']);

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

  test.each([
    [
      'INLINE_OPAQUE - between words',
      p(t('aaa'), s(), katex, s(), t('bbb')),
      'aaa',
      ['aaa', '[nodeType=3:" "]', '[deleted-element]', '[deleted-space]', 'bbb'],
      ['aaa', '[nodeType=3:" "]', '[opaque:span]', '[nodeType=3:" "]', 'bbb']
    ],
    [
      'INLINE_OPAQUE - first',
      p(katex, s(), t('bbb')),
      'bbb',
      ['[deleted-element]', '[deleted-space]', 'bbb'],
      ['[opaque:span]', '[nodeType=3:" "]', 'bbb']
    ],
    [
      'INLINE_OPAQUE - only content',
      p(katex),
      '[anchor]',
      ['[anchor]', '[deleted-element]'],
      ['[deleted-element]', '[opaque:span]']
    ],
    [
      'opaque img',
      p(t('aaa'), s(), img({ class: 'jsed-opaque', style: inlineStyleHackVal })),
      'aaa',
      ['aaa', '[deleted-space]', '[deleted-element]'],
      ['aaa', '[nodeType=3:" "]', '[opaque:img]']
    ]
  ])('delete %s', (_, html, seated, expected, undone) => {
    // arrange
    const doc = makeRoot(html);
    const line = doc.root.firstChild as HTMLElement;
    const opaque = line.querySelector('.katex, img') as HTMLElement;
    const state = createState(doc, opaque);

    // act
    const record = DeleteAtCursor.run(state)!;

    // assert
    expect(identify(state.getPlace())).toBe(seated);
    expect(identifyChildren(line)).toEqual(expected);

    // act
    record.undo(editorState(state));

    // assert
    expect(state.getPlace()).toBe(opaque);
    expect(identifyChildren(line)).toEqual(undone);

    // act
    record.redo(editorState(state));

    // assert
    expect(identify(state.getPlace())).toBe(seated);
    expect(identifyChildren(line)).toEqual(expected);
  });
});

describe('DeleteAtCursor on an isolated INLINE_OPAQUE', () => {
  test('leaves a single ANCHOR', () => {
    // arrange
    const doc = makeRoot(p(`<span class="jsed-opaque" style="${inlineStyleHackVal}">x</span>`));
    const editor = new Editor(
      EditorStateImpl.createNull({ document: doc, userInput: Controller.createNull().input })
    );
    editor.start();
    editor.handleEnter();
    const cursor = editor.getCursor()!;
    cursor.moveNext();
    const line = doc.root.firstChild as HTMLElement;
    const opaque = cursor.getPlace();
    const [first, last] = line.querySelectorAll<HTMLElement>(`.${JSED_ANCHOR_CLASS}`);
    const before = Array.from(line.children);

    // act
    cursor.delete();

    // assert
    expect(Array.from(line.querySelectorAll(`.${JSED_ANCHOR_CLASS}`))).toEqual([first]);
    expect(opaque.isConnected).toBe(false);
    expect(cursor.getPlace()).toBe(first);

    // act
    editor.undo();

    // assert
    expect(Array.from(line.children)).toEqual(before);
    expect(before).toEqual([first, opaque, last]);
    expect(cursor.getPlace()).toBe(opaque);

    // act
    editor.redo();

    // assert
    expect(Array.from(line.querySelectorAll(`.${JSED_ANCHOR_CLASS}`))).toEqual([first]);
    expect(opaque.isConnected).toBe(false);
    expect(cursor.getPlace()).toBe(first);
  });
});

describe('DeleteAtCursor replay around later tombstones', () => {
  test.each([
    ['TOKEN', p({ id: 'p1' }, t('one'))],
    ['INLINE_OPAQUE', p({ id: 'p1' }, katex)]
  ])('%s: ANCHOR keeps its seat', (_, html) => {
    // arrange: type two words into the ANCHOR, then undo both records
    const doc = makeRoot(html);
    const seat = doc.root.querySelector<HTMLElement>(`.${JSED_TOKEN_CLASS}, .katex`)!;
    const state = createState(doc, seat);
    const deletion = DeleteAtCursor.run(state)!;
    const typing = ReplaceWithText.run(state, 'x yy')!;
    const typed = identifyChildren(byId(doc, 'p1'));
    typing.undo(editorState(state));
    deletion.undo(editorState(state));

    // act
    deletion.redo(editorState(state));
    typing.redo(editorState(state));

    // assert
    expect(identifyChildren(byId(doc, 'p1'))).toEqual(typed);
    expect(getValue(state.getPlace())).toBe('yy');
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
