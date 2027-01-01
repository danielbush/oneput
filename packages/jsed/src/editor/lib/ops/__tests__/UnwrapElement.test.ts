import { Controller } from '@oneput/oneput';
import { describe, expect, test } from 'vitest';
import {
  byId,
  em,
  frag,
  identifyChildren,
  inlineStyleHack,
  makeRoot,
  p,
  span,
  strong
} from '../../../../test/util.js';
import { EditorState } from '../../EditorState.js';
import { UnwrapElement } from '../UnwrapElement.js';
import type { JsedDocument } from '../../../../JsedDocument.js';

/** Children of `p1` without DOM_RETENTION markers left by normalization undo. */
function layout(doc: JsedDocument): string[] {
  return identifyChildren(byId(doc, 'p1')).filter((id) => id !== '[deleted-element]');
}

function start(doc: JsedDocument): EditorState {
  const state = EditorState.createNull({
    document: doc,
    userInput: Controller.createNull().input
  });
  state.start();
  return state;
}

describe('UnwrapElement.run', () => {
  test('inline em: children move up, focus moves to child', () => {
    // arrange
    const doc = makeRoot(
      frag(
        p({ id: 'p1' }, 'a ', em({ id: 'e', ...inlineStyleHack }, strong({ id: 's' }, 'b')), ' c')
      )
    );
    const state = start(doc);
    const wrapper = byId(doc, 'e');
    state.nav.FOCUS(wrapper);

    // act
    const record = UnwrapElement.run(state);

    // assert
    expect(record).toBeDefined();
    expect(wrapper.isConnected).toBe(false);
    expect(byId(doc, 's').parentElement).toBe(byId(doc, 'p1'));
    expect(state.nav.getFocus()).toBe(byId(doc, 's'));
    state.destroy();
  });

  test('undo/redo keep wrapper and child identity', () => {
    // arrange
    const doc = makeRoot(
      frag(
        p({ id: 'p1' }, 'a ', em({ id: 'e', ...inlineStyleHack }, strong({ id: 's' }, 'b')), ' c')
      )
    );
    const state = start(doc);
    const wrapper = byId(doc, 'e');
    const child = byId(doc, 's');
    state.nav.FOCUS(wrapper);
    const before = layout(doc);
    const record = UnwrapElement.run(state)!;
    const after = layout(doc);

    // act
    record.undo(state);

    // assert
    expect(layout(doc)).toEqual(before);
    expect(byId(doc, 'e')).toBe(wrapper);
    expect(child.parentElement).toBe(wrapper);
    expect(state.nav.getFocus()).toBe(wrapper);

    // act
    record.redo(state);

    // assert
    expect(layout(doc)).toEqual(after);
    expect(wrapper.isConnected).toBe(false);
    expect(state.nav.getFocus()).toBe(child);
    state.destroy();
  });

  test('empty wrapper round trips', () => {
    // arrange
    const doc = makeRoot(frag(p({ id: 'p1' }, 'a ', em({ id: 'e', ...inlineStyleHack }), ' c')));
    const state = start(doc);
    const wrapper = byId(doc, 'e');
    state.nav.FOCUS(wrapper);
    const before = layout(doc);

    // act
    const record = UnwrapElement.run(state)!;

    // assert
    expect(wrapper.isConnected).toBe(false);

    // act
    record.undo(state);

    // assert
    expect(layout(doc)).toEqual(before);
    expect(byId(doc, 'e')).toBe(wrapper);

    // act
    record.redo(state);

    // assert
    expect(wrapper.isConnected).toBe(false);
    state.destroy();
  });

  test('nested inline: unwrap outer keeps inner', () => {
    // arrange
    const doc = makeRoot(
      frag(p({ id: 'p1' }, em({ id: 'o', ...inlineStyleHack }, 'x ', strong({ id: 'i' }, 'y'))))
    );
    const state = start(doc);
    state.nav.FOCUS(byId(doc, 'o'));
    const before = layout(doc);

    // act
    const record = UnwrapElement.run(state)!;

    // assert
    expect(byId(doc, 'i').parentElement).toBe(byId(doc, 'p1'));

    // act
    record.undo(state);

    // assert
    expect(layout(doc)).toEqual(before);
    expect(byId(doc, 'i').parentElement).toBe(byId(doc, 'o'));
    state.destroy();
  });

  test('tokenization merging children: undo/redo keep content', () => {
    // arrange
    const doc = makeRoot(
      frag(p({ id: 'p1' }, 'a ', em({ id: 'e', ...inlineStyleHack }, ' b'), ' c'))
    );
    const state = start(doc);
    const wrapper = byId(doc, 'e');
    state.nav.FOCUS(wrapper);
    const record = UnwrapElement.run(state)!;
    state.enterEditing(byId(doc, 'p1'));
    state.exitEditing();

    // act
    record.undo(state);

    // assert
    expect(wrapper.textContent).toContain('b');
    expect(byId(doc, 'p1').textContent?.replace(/\s+/g, ' ')).toBe('a b c');

    // act & assert
    expect(() => record.redo(state)).not.toThrow();
    expect(wrapper.isConnected).toBe(false);
    expect(byId(doc, 'p1').textContent?.replace(/\s+/g, ' ')).toBe('a b c');
    state.destroy();
  });

  test('hidden child: focus skips it', () => {
    // arrange
    const doc = makeRoot(
      frag(
        p(
          { id: 'p1' },
          'a ',
          em(
            { id: 'e', ...inlineStyleHack },
            strong({ id: 'h', hidden: 'true' }, 'x'),
            strong({ id: 's' }, 'b')
          ),
          ' c'
        )
      )
    );
    const state = start(doc);
    state.nav.FOCUS(byId(doc, 'e'));

    // act
    UnwrapElement.run(state);

    // assert
    expect(state.nav.getFocus()).toBe(byId(doc, 's'));
    state.destroy();
  });

  test('only hidden children: focus falls back to a navigable element', () => {
    // arrange
    const doc = makeRoot(
      frag(
        p(
          { id: 'p1' },
          'a ',
          em({ id: 'e', ...inlineStyleHack }, strong({ id: 'h', hidden: 'true' }, 'x')),
          ' c'
        )
      )
    );
    const state = start(doc);
    state.nav.FOCUS(byId(doc, 'e'));

    // act
    UnwrapElement.run(state);

    // assert
    expect(state.nav.getFocus()).toBe(byId(doc, 'p1'));
    state.destroy();
  });

  test('focus-transparent child: focus skips it', () => {
    // arrange
    const doc = makeRoot(
      frag(
        p(
          { id: 'p1' },
          em(
            { id: 'e', ...inlineStyleHack },
            span({ id: 't', 'data-jsed-focus': 'off' }, 'x'),
            strong({ id: 's' }, 'b')
          )
        )
      )
    );
    const state = start(doc);
    state.nav.FOCUS(byId(doc, 'e'));

    // act
    UnwrapElement.run(state);

    // assert
    expect(state.nav.getFocus()).toBe(byId(doc, 's'));
    state.destroy();
  });

  test('block focus is a no-op', () => {
    // arrange
    const doc = makeRoot(frag(p({ id: 'p1' }, 'a')));
    const state = start(doc);
    state.nav.FOCUS(byId(doc, 'p1'));
    const before = doc.root.innerHTML;

    // act & assert
    expect(UnwrapElement.run(state)).toBeUndefined();
    expect(doc.root.innerHTML).toBe(before);
    state.destroy();
  });

  test.each(['img', 'br', 'hr', 'wbr'])('void %s is a no-op', (tag) => {
    // arrange
    const doc = makeRoot(`<p id="p1">a <${tag} id="v" style="${inlineStyleHack.style}"> c</p>`);
    const el = byId(doc, 'v');
    const state = start(doc);
    state.nav.FOCUS(el);
    const before = doc.root.innerHTML;

    // act
    const record = UnwrapElement.run(state);

    // assert
    expect(record).toBeUndefined();
    expect(el.isConnected).toBe(true);
    expect(doc.root.innerHTML).toBe(before);
    state.destroy();
  });

  test('root focus is a no-op', () => {
    // arrange
    const doc = makeRoot(frag(p({ id: 'p1' }, 'a')));
    const state = start(doc);
    state.nav.FOCUS(doc.root);

    // act & assert
    expect(UnwrapElement.run(state)).toBeUndefined();
    state.destroy();
  });
});
