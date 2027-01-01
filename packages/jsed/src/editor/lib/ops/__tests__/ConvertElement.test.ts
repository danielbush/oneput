import { Controller } from '@oneput/oneput';
import { describe, expect, test } from 'vitest';
import {
  byId,
  frag,
  identifyChildren,
  li,
  makeRoot,
  p,
  section,
  table,
  tbody,
  td,
  tr,
  ul
} from '../../../../test/util.js';
import { EditorState, type EditorElementChangeEvent } from '../../EditorState.js';
import { ConvertElement } from '../ConvertElement.js';
import type { JsedDocument } from '../../../../JsedDocument.js';

function start(doc: JsedDocument): EditorState {
  const state = EditorState.createNull({
    document: doc,
    userInput: Controller.createNull().input
  });
  state.start();
  return state;
}

describe('ConvertElement.run', () => {
  test('p -> h2 moves children, focuses new element, emits', () => {
    // arrange
    const doc = makeRoot(frag(p({ id: 'p1' }, 'one two'), p({ id: 'p2' }, 'three')));
    const state = start(doc);
    const original = byId(doc, 'p1');
    const children = Array.from(original.childNodes);
    state.nav.FOCUS(original);
    const events: EditorElementChangeEvent[] = [];
    state.eventsEmitter.subscribe({ onElementChange: (e) => events.push(e) });

    // act
    const record = ConvertElement.run(state, 'h2');

    // assert
    const converted = state.nav.getFocus()!;
    expect(record).toBeDefined();
    expect(converted.tagName).toBe('H2');
    expect(original.isConnected).toBe(false);
    expect(children.every((c) => c.parentNode === converted)).toBe(true);
    expect(events).toEqual([{ type: 'focusable-patched', element: converted }]);
    state.destroy();
  });

  test('undo restores original element and FOCUS; redo reapplies', () => {
    // arrange
    const doc = makeRoot(frag(p({ id: 'p1' }, 'one two'), p({ id: 'p2' }, 'three')));
    const state = start(doc);
    const original = byId(doc, 'p1');
    state.nav.FOCUS(original);
    const before = doc.root.innerHTML;
    const record = ConvertElement.run(state, 'h2')!;
    const converted = state.nav.getFocus()!;
    const after = doc.root.innerHTML;

    // act
    record.undo(state);

    // assert
    expect(doc.root.innerHTML).toBe(before);
    expect(original.isConnected).toBe(true);
    expect(state.nav.getFocus()).toBe(original);

    // act
    record.redo(state);

    // assert
    expect(doc.root.innerHTML).toBe(after);
    expect(state.nav.getFocus()).toBe(converted);
    state.destroy();
  });

  test('ul <-> ol round trip', () => {
    // arrange
    const doc = makeRoot(frag(ul({ id: 'u' }, li({}, 'a'), li({}, 'b'))));
    const state = start(doc);
    const original = byId(doc, 'u');
    state.nav.FOCUS(original);
    const before = doc.root.innerHTML;

    // act
    const record = ConvertElement.run(state, 'ol')!;

    // assert
    expect(state.nav.getFocus()!.tagName).toBe('OL');
    expect(state.nav.getFocus()!.querySelectorAll('li')).toHaveLength(2);

    // act
    record.undo(state);

    // assert
    expect(doc.root.innerHTML).toBe(before);
    expect(state.nav.getFocus()).toBe(original);
    state.destroy();
  });

  test('root focus is a no-op', () => {
    // arrange
    const doc = makeRoot(frag(p({ id: 'p1' }, 'one')));
    const state = start(doc);
    state.nav.FOCUS(doc.root);
    const before = doc.root.innerHTML;

    // act & assert
    expect(ConvertElement.run(state, 'h2')).toBeUndefined();
    expect(doc.root.innerHTML).toBe(before);
    state.destroy();
  });

  test('detached focus is a no-op', () => {
    // arrange
    const doc = makeRoot(frag(p({ id: 'p1' }, 'one'), p({ id: 'p2' }, 'two')));
    const state = start(doc);
    const detached = byId(doc, 'p1');
    state.nav.FOCUS(detached);
    detached.remove();

    // act
    const record = ConvertElement.run(state, 'h2');

    // assert
    expect(record).toBeUndefined();
    expect(detached.localName).toBe('p');
    expect(state.nav.getFocus()).toBe(detached);
    state.destroy();
  });

  test('same tag is a no-op', () => {
    // arrange
    const doc = makeRoot(frag(p({ id: 'p1', class: 'x' }, 'one')));
    const state = start(doc);
    const original = byId(doc, 'p1');
    state.nav.FOCUS(original);
    const before = doc.root.innerHTML;

    // act
    const record = ConvertElement.run(state, 'p');

    // assert
    expect(record).toBeUndefined();
    expect(doc.root.innerHTML).toBe(before);
    expect(original.isConnected).toBe(true);
    expect(state.nav.getFocus()).toBe(original);
    state.destroy();
  });

  test('same tag ignores case', () => {
    // arrange
    const doc = makeRoot(frag(p({ id: 'p1' }, 'one')));
    const state = start(doc);
    state.nav.FOCUS(byId(doc, 'p1'));

    // act & assert
    expect(ConvertElement.run(state, 'P')).toBeUndefined();
    state.destroy();
  });

  test('parent loose text is wrapped and undo unwraps it', () => {
    // arrange
    const doc = makeRoot(frag(section({ id: 's' }, p({ id: 'p1' }, 'one'))));
    const state = start(doc);
    const parent = byId(doc, 's');
    parent.append('loose');
    state.nav.FOCUS(byId(doc, 'p1'));
    const before = identifyChildren(parent);

    // act
    const record = ConvertElement.run(state, 'div')!;

    // assert
    expect(identifyChildren(parent)).toEqual(['[element:div#p1]', '[implicit-line]']);

    // act
    record.undo(state);

    // assert
    const markers = '[deleted-element]';
    expect(identifyChildren(parent).filter((id) => id !== markers)).toEqual(before);
    state.destroy();
  });

  test.each([
    ['td -> div', 'div', false],
    ['td -> th', 'th', true]
  ])('%s', (_name, tagName, converts) => {
    // arrange
    const doc = makeRoot(table(tbody(tr(td({ id: 'c' }, 'one')))));
    const state = start(doc);
    const cell = byId(doc, 'c');
    state.nav.FOCUS(cell);

    // act
    const record = ConvertElement.run(state, tagName);

    // assert
    expect(!!record).toBe(converts);
    expect(byId(doc, 'c').localName).toBe(converts ? 'th' : 'td');
    expect(cell.isConnected).toBe(!converts);
    state.destroy();
  });

  test('editing is a no-op', () => {
    // arrange
    const doc = makeRoot(p({ id: 'p1' }, 'one'));
    const state = start(doc);
    const original = byId(doc, 'p1');
    state.nav.FOCUS(original);
    state.enterEditing();

    // act
    const record = ConvertElement.run(state, 'h2');

    // assert
    expect(record).toBeUndefined();
    expect(original.isConnected).toBe(true);
    state.destroy();
  });
});
