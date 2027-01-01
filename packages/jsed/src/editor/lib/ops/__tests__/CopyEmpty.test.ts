import { describe, expect, test } from 'vitest';
import { Controller } from '@oneput/oneput';
import {
  byId,
  em,
  frag,
  identifyChildren,
  inlineStyleHack,
  makeRoot,
  p
} from '../../../../test/util.js';
import { EditorState, type EditorElementChangeEvent } from '../../EditorState.js';
import type { JsedDocument } from '../../../../JsedDocument.js';
import { CopyEmpty } from '../CopyEmpty.js';

function getEditorState(doc: JsedDocument): EditorState {
  const state = EditorState.createNull({
    document: doc,
    userInput: Controller.createNull().input
  });
  state.start();
  return state;
}

describe('CopyEmpty.run', () => {
  test.each([
    ['after', 1],
    ['before', 0]
  ] as const)('%s: inserts, focuses and announces', (position, index) => {
    // arrange
    const doc = makeRoot(p({ id: 'p1' }, 'foo'));
    const state = getEditorState(doc);
    const changes: EditorElementChangeEvent[] = [];
    state.eventsEmitter.subscribe({ onElementChange: (event) => changes.push(event) });

    // act
    const record = CopyEmpty.run(state, position);

    // assert
    const element = doc.root.children[index] as HTMLElement;
    expect(record).toBeDefined();
    expect(element.id).toBe('');
    expect(identifyChildren(element)).toEqual(['[anchor]']);
    expect(state.nav.getFocus()).toBe(element);
    expect(changes).toEqual([{ type: 'focusable-inserted', element }]);
    state.destroy();
  });

  test('edit mode', () => {
    // arrange
    const doc = makeRoot(p({ id: 'p1' }, 'foo'));
    const state = getEditorState(doc);
    state.enterEditing(byId(doc, 'p1'));

    // act
    const record = CopyEmpty.run(state, 'after');

    // assert
    expect(record).toBeUndefined();
    expect(doc.root.children).toHaveLength(1);
    state.destroy();
  });

  test('document root', () => {
    // arrange
    const doc = makeRoot(p({ id: 'p1' }, 'foo'));
    const state = getEditorState(doc);
    state.nav.FOCUS(doc.root);

    // act
    const record = CopyEmpty.run(state, 'after');

    // assert
    expect(record).toBeUndefined();
    expect(identifyChildren(doc.root)).toEqual(['[element:p#p1]']);
    state.destroy();
  });

  test('inline flow', () => {
    // arrange
    const doc = makeRoot(p({ id: 'p1' }, em({ id: 'e', ...inlineStyleHack }, 'b')));
    const state = getEditorState(doc);
    state.nav.FOCUS(byId(doc, 'e'));

    // act
    const record = CopyEmpty.run(state, 'after');

    // assert
    expect(record).toBeUndefined();
    expect(byId(doc, 'p1').querySelectorAll('em')).toHaveLength(1);
    state.destroy();
  });
});

describe('CopyEmpty undo / redo', () => {
  test.each(['after', 'before'] as const)('%s: same element and FOCUS', (position) => {
    // arrange
    const doc = makeRoot(frag(p({ id: 'p1' }, 'foo'), p({ id: 'p2' }, 'bar')));
    const state = getEditorState(doc);
    const original = byId(doc, 'p1');
    const record = CopyEmpty.run(state, position)!;
    const element = state.nav.getFocus()!;

    // act
    record.undo(state);

    // assert
    expect(element.isConnected).toBe(false);
    expect(identifyChildren(doc.root)).toContain('[deleted-element]');
    expect(state.nav.getFocus()).toBe(original);

    // act
    record.redo(state);

    // assert
    expect(element.isConnected).toBe(true);
    expect(state.nav.getFocus()).toBe(element);
    state.destroy();
  });
});
