import { describe, expect, it, test, vi } from 'vitest';
import { Editor } from '../../Editor.js';
import {
  byId,
  div,
  em,
  findTokenByText,
  frag,
  identify,
  identifyChildren,
  inlineStyleHack,
  makeRoot,
  p,
  s,
  t
} from '../../../test/util.js';
import { getValue } from '../../../lib/ops/token.js';
import { Tokenizer } from '../../../lib/ops/Tokenizer.js';
import {
  isOpaque,
  isToken,
  JSED_ELEMENT_INDICATOR,
  JSED_IGNORE_CLASS
} from '../../../lib/core/taxonomy.js';
import type { JsedDocument } from '../../../JsedDocument.js';
import { Controller } from '@oneput/oneput';

function createNullEditor(doc: JsedDocument): Editor {
  return Editor.createNull({
    document: doc,
    userInput: Controller.createNull().input
  });
}

describe('Editor', () => {
  test('indicator label follows a patched attribute', () => {
    // arrange
    const doc = makeRoot(p({ id: 'p1' }, 'one'));
    const editor = createNullEditor(doc);
    editor.start();
    editor.setIndicatorLabelRenderer((el, label) => el.getAttribute('title') ?? label);

    // act
    editor.focusOps.patchElement(byId(doc, 'p1'), { attributes: { title: 'named' } });

    // assert
    const badge = document.querySelector<HTMLElement>(`.${JSED_ELEMENT_INDICATOR}`);
    expect(badge?.innerText).toBe('named');
    editor.destroy();
  });

  test('throwing label renderer keeps the patch undoable', () => {
    // arrange
    const doc = makeRoot(p({ id: 'p1' }, 'one'));
    const editor = createNullEditor(doc);
    editor.start();
    editor.setIndicatorLabelRenderer(() => {
      throw new Error('renderer');
    });

    // act
    editor.focusOps.patchElement(byId(doc, 'p1'), { attributes: { title: 'named' } });

    // assert
    const badge = document.querySelector<HTMLElement>(`.${JSED_ELEMENT_INDICATOR}`);
    expect(badge?.innerText).toBe('P');
    expect(editor.canUndo()).toBe(true);
    editor.undo();
    expect(byId(doc, 'p1').hasAttribute('title')).toBe(false);
    editor.destroy();
  });

  test('indicator label follows a rolled back transaction', () => {
    // arrange
    const doc = makeRoot(p({ id: 'p1' }, 'one'));
    const editor = createNullEditor(doc);
    editor.start();
    editor.setIndicatorLabelRenderer((el, label) => el.getAttribute('title') ?? label);

    // act
    editor.transaction({ undoable: true }, () => {
      editor.focusOps.patchElement(byId(doc, 'p1'), { attributes: { title: 'named' } });
      return false;
    });

    // assert
    const badge = document.querySelector<HTMLElement>(`.${JSED_ELEMENT_INDICATOR}`);
    expect(badge?.innerText).toBe('P');
    editor.destroy();
  });

  describe('transaction', () => {
    it('commits several operations as one undo and redo', () => {
      // arrange
      const doc = makeRoot(frag(p({ id: 'p1' }, 'one'), p({ id: 'p2' }, 'two')));
      const editor = createNullEditor(doc);
      editor.start();

      // act
      const succeeded = editor.transaction({ undoable: true }, () => {
        const first = editor.focusOps.insertNewAfter({ tagName: 'p' });
        const second = editor.focusOps.insertNewAfter({ tagName: 'p' });
        return first && second;
      });

      // assert
      expect(succeeded).toBe(true);
      expect(identifyChildren(doc.root)).toEqual([
        '[element:p#p1]',
        '[element:p]',
        '[element:p]',
        '[element:p#p2]'
      ]);

      // act
      editor.undo();

      // assert
      expect(identifyChildren(doc.root)).toEqual([
        '[element:p#p1]',
        '[deleted-element]',
        '[deleted-element]',
        '[element:p#p2]'
      ]);
      expect(editor.canUndo()).toBe(false);
      expect(editor.canRedo()).toBe(true);

      // act
      editor.redo();

      // assert
      expect(identifyChildren(doc.root)).toEqual([
        '[element:p#p1]',
        '[element:p]',
        '[element:p]',
        '[element:p#p2]'
      ]);

      editor.destroy();
    });
  });

  describe('REQUEST_FOCUS (view mode): User clicks/touches', () => {
    it('first REQUEST_FOCUS in view mode tokenizes the focused LINE but stays in view mode', () => {
      // arrange
      const doc = makeRoot(
        frag(
          p(
            { id: 'p1' }, //
            'foo bar'
          ),
          p(
            { id: 'p2' }, //
            'baz qux'
          )
        )
      );
      const editor = createNullEditor(doc);
      editor.start();
      const p2 = byId(doc, 'p2');

      // act
      editor.nav.REQUEST_FOCUS(p2);

      // assert
      expect(editor.isEditing()).toBe(false);
      expect(editor.nav.getFocus()).toBe(p2);
      expect(p2.querySelectorAll('.jsed-token')).toHaveLength(2);

      editor.destroy();
    });

    it('focusing a new FOCUSABLE tokenizes that new LINE without entering edit mode', () => {
      // arrange
      const doc = makeRoot(frag(p({ id: 'p1' }, 'foo bar'), p({ id: 'p2' }, 'baz qux')));
      const editor = createNullEditor(doc);
      editor.start();
      const p1 = byId(doc, 'p1');
      const p2 = byId(doc, 'p2');

      expect(p1.querySelectorAll('.jsed-token')).toHaveLength(2);
      expect(p2.querySelectorAll('.jsed-token')).toHaveLength(0);

      // act
      editor.nav.REQUEST_FOCUS(p2);

      // assert
      expect(editor.isEditing()).toBe(false);
      expect(editor.nav.getFocus()).toBe(p2);
      expect(p1.querySelectorAll('.jsed-token')).toHaveLength(2);
      expect(p2.querySelectorAll('.jsed-token')).toHaveLength(2);

      editor.destroy();
    });

    it('re-focusing an already-tokenized LINE is idempotent at the DOM level', () => {
      // arrange
      const doc = makeRoot(frag(p({ id: 'p1' }, 'foo bar'), p({ id: 'p2' }, 'baz qux')));
      const editor = createNullEditor(doc);
      editor.start();
      const p1 = byId(doc, 'p1');
      const p2 = byId(doc, 'p2');

      const originalTokens = Array.from(p1.querySelectorAll('.jsed-token'));
      expect(originalTokens).toHaveLength(2);

      editor.nav.REQUEST_FOCUS(p2);
      expect(editor.nav.getFocus()).toBe(p2);

      // act
      editor.nav.REQUEST_FOCUS(p1);

      // assert
      const retokenizedTokens = Array.from(p1.querySelectorAll('.jsed-token'));
      expect(editor.isEditing()).toBe(false);
      expect(editor.nav.getFocus()).toBe(p1);
      expect(retokenizedTokens).toHaveLength(2);
      expect(retokenizedTokens).toEqual(originalTokens);
      expect(p1.querySelector('.jsed-token .jsed-token')).toBeNull();

      editor.destroy();
    });

    it('ignores REQUEST_FOCUS on an element inside an IGNORABLE ancestor', () => {
      // arrange
      const doc = makeRoot(
        frag(
          p({ id: 'p1' }, 'foo bar'),
          p(
            { id: 'p2' },
            '<span class="jsed-ignore"><em id="ignored-target" style="display:inline;">debug</em></span>'
          )
        )
      );
      const editor = createNullEditor(doc);
      editor.start();
      const p1 = byId(doc, 'p1');
      const p2 = byId(doc, 'p2');
      const ignoredTarget = byId(doc, 'ignored-target');

      expect(editor.nav.getFocus()).toBe(p1);
      expect(p1.querySelectorAll('.jsed-token')).toHaveLength(2);
      expect(p2.querySelectorAll('.jsed-token')).toHaveLength(0);

      // act
      editor.nav.REQUEST_FOCUS(ignoredTarget);

      // assert
      expect(editor.isEditing()).toBe(false);
      expect(editor.nav.getFocus()).toBe(p1);
      expect(p1.querySelectorAll('.jsed-token')).toHaveLength(2);
      expect(p2.querySelectorAll('.jsed-token')).toHaveLength(0);

      editor.destroy();
    });

    test('background cleanup detokenizes the oldest inactive LINE after enough normal interactions', async () => {
      // arrange
      vi.useFakeTimers();
      const doc = makeRoot(
        frag(
          p({ id: 'p1' }, 'aaa'),
          p({ id: 'p2' }, 'bbb'),
          p({ id: 'p3' }, 'ccc'),
          p({ id: 'p4' }, 'ddd')
        )
      );
      const editor = createNullEditor(doc);
      editor.start();
      const p1 = byId(doc, 'p1');
      const p2 = byId(doc, 'p2');
      const p3 = byId(doc, 'p3');
      const p4 = byId(doc, 'p4');

      // act
      editor.nav.REQUEST_FOCUS(p2);
      editor.nav.REQUEST_FOCUS(p3);
      editor.nav.REQUEST_FOCUS(p4);
      await vi.runAllTimersAsync();

      // assert
      expect(editor.isEditing()).toBe(false);
      expect(editor.nav.getFocus()).toBe(p4);
      expect(p1.querySelector('.jsed-token')).toBeNull();
      expect(p2.querySelector('.jsed-token')?.textContent).toBe('bbb');
      expect(p3.querySelector('.jsed-token')?.textContent).toBe('ccc');
      expect(p4.querySelector('.jsed-token')?.textContent).toBe('ddd');

      editor.destroy();
      vi.useRealTimers();
    });

    it('clicking a token in another already-tokenized FOCUSABLE requires two interactions', () => {
      // arrange
      const doc = makeRoot(frag(p({ id: 'p1' }, 'foo bar'), p({ id: 'p2' }, 'baz qux')));
      const editor = Editor.createNull({
        document: doc,
        userInput: Controller.createNull().input
      });
      editor.start();
      const p1 = byId(doc, 'p1');
      const p2 = byId(doc, 'p2');

      editor.nav.REQUEST_FOCUS(p2);
      const p1FirstToken = p1.querySelector('.jsed-token') as HTMLElement;

      // act
      editor.nav.REQUEST_FOCUS(p1FirstToken);

      // assert
      expect(editor.isEditing()).toBe(false);
      expect(editor.nav.getFocus()).toBe(p1);

      // act
      editor.nav.REQUEST_FOCUS(p1FirstToken);

      // assert
      expect(editor.isEditing()).toBe(true);
      expect(editor.getCursor()?.getPlace()).toBe(p1FirstToken);

      editor.destroy();
    });
  });

  describe('REQUEST_FOCUS (edit mode): User clicks/touches', () => {
    it('exiting edit mode by focusing another element quick-descends and tokenizes the new focus target', () => {
      // arrange
      const doc = makeRoot(frag(p({ id: 'p1' }, 'foo bar'), p({ id: 'p2' }, 'baz qux')));
      const editor = Editor.createNull({
        document: doc,
        userInput: Controller.createNull().input
      });
      editor.start();
      editor.enterEditing(byId(doc, 'p1'));
      const p2 = byId(doc, 'p2');

      // act
      editor.nav.REQUEST_FOCUS(p2);

      // assert
      expect(editor.isEditing()).toBe(false);
      expect(editor.nav.getFocus()).toBe(p2);
      expect(p2.querySelectorAll('.jsed-token')).toHaveLength(2);

      editor.destroy();
    });
  });

  // Action = Key or menu
  describe('FOCUS-based actions (view mode)', () => {
    describe('handleRight', () => {
      it('descends within the focused subtree in view mode', () => {
        // arrange
        const doc = makeRoot(frag(p({ id: 'p1' }, 'foo bar'), p({ id: 'p2' }, 'baz qux')));
        const editor = createNullEditor(doc);
        editor.start();
        const p1 = byId(doc, 'p1');

        // act
        editor.moveNext();

        // assert
        expect(editor.isEditing()).toBe(false);
        expect(editor.nav.getFocus()).toBe(p1);

        editor.destroy();
      });
    });

    describe('handleUp', () => {
      it('moves FOCUS to the previous sibling', () => {
        // arrange
        const doc = makeRoot(
          frag(
            p({ id: 'p1' }, 'foo'), //
            p({ id: 'p2' }, 'bar'),
            p({ id: 'p3' }, 'baz')
          )
        );
        const editor = createNullEditor(doc);
        editor.start();

        editor.nav.REQUEST_FOCUS(byId(doc, 'p2'));

        // act
        editor.moveUp();

        // assert
        expect(editor.nav.getFocus()).toBe(byId(doc, 'p1'));

        editor.destroy();
      });
    });

    describe('handleDown', () => {
      it('moves FOCUS to the next sibling', () => {
        // arrange
        const doc = makeRoot(
          frag(
            p({ id: 'p1' }, 'foo'), //
            p({ id: 'p2' }, 'bar'),
            p({ id: 'p3' }, 'baz')
          )
        );
        const editor = createNullEditor(doc);
        editor.start();

        editor.nav.REQUEST_FOCUS(byId(doc, 'p2'));

        // act
        editor.moveDown();

        // assert
        expect(editor.nav.getFocus()).toBe(byId(doc, 'p3'));

        editor.destroy();
      });
    });

    describe('handleEnter - user initiates editing', () => {
      test('from a focused LINE with a leading OPAQUE lands the CURSOR on that OPAQUE', () => {
        // arrange
        const doc = makeRoot(
          '<div id="d1"><span class="katex" style="display:inline;">x²</span> after opaque</div>'
        );
        const editor = createNullEditor(doc);
        editor.start();
        const div1 = byId(doc, 'd1');

        editor.nav.REQUEST_FOCUS(div1);

        // act
        const result = editor.handleEnter();

        // assert
        expect(result.isOk()).toBe(true);
        expect(editor.isEditing()).toBe(true);
        expect(editor.getCursor()?.getPlace()).toBeDefined();
        expect(identify(editor.getCursor()?.getPlace())).toBe('[anchor]');

        editor.destroy();
      });
    });
  });

  describe('CURSOR-based actions (edit mode)', () => {
    describe('wrap cursor element tag', () => {
      it('wraps the current TOKEN and keeps the CURSOR on that TOKEN', () => {
        // arrange
        const doc = makeRoot(p({ id: 'p1' }, 'foo bar'));
        const editor = createNullEditor(doc);
        const p1 = byId(doc, 'p1');
        editor.enterEditing(p1);
        const cursorToken = editor.getCursor()?.getPlace() as HTMLElement;
        expect(identifyChildren(doc.root)).toEqual(['[element:p#p1]']);
        expect(identifyChildren(p1)).toEqual(['foo', '[nodeType=3:" "]', 'bar']);

        // act
        editor.getCursor()!.wrap('em');

        // assert
        expect(identifyChildren(doc.root)).toEqual(['[element:p#p1]']);
        expect(identifyChildren(p1)).toEqual(['[element:em]', '[nodeType=3:" "]', 'bar']);
        expect(editor.getCursor()?.getPlace()).toBe(cursorToken);
        expect(editor.nav.getFocus()).toBe(p1.firstChild);

        editor.destroy();
      });

      it('wraps the current OPAQUE and keeps the CURSOR on that OPAQUE', () => {
        // arrange
        const doc = makeRoot(
          '<div id="d1"><span class="katex" style="display:inline;">x²</span> after opaque</div>'
        );
        const editor = createNullEditor(doc);
        const d1 = byId(doc, 'd1');
        editor.enterEditing(d1);
        const opaque = editor.getCursor()?.getPlace() as HTMLElement;
        expect(identifyChildren(doc.root)).toEqual(['[element:div#d1]']);
        expect(identifyChildren(d1)).toEqual([
          '[opaque:span]',
          '[nodeType=3:" "]',
          'after',
          '[nodeType=3:" "]',
          'opaque'
        ]);

        // act
        editor.getCursor()!.wrap('em');

        // assert
        expect(identifyChildren(doc.root)).toEqual(['[element:div#d1]']);
        expect(identifyChildren(d1)).toEqual([
          '[element:em]',
          '[nodeType=3:" "]',
          'after',
          '[nodeType=3:" "]',
          'opaque'
        ]);
        const wrapper = d1.querySelector('em') as HTMLElement;
        expect(identifyChildren(wrapper)).toEqual(['[opaque:span]']);
        expect(isOpaque(editor.getCursor()?.getPlace() ?? null)).toBe(true);
        expect(editor.getCursor()?.getPlace()).toBe(opaque);

        editor.destroy();
      });

      it('wraps the active SELECTION and clears the transient selection wrappers', () => {
        // arrange
        const doc = makeRoot(p({ id: 'p1' }, 'foo bar'));
        const editor = createNullEditor(doc);
        const p1 = byId(doc, 'p1');
        let documentChanges = 0;
        editor.eventsEmitter.subscribe({
          onDocumentChange: () => {
            documentChanges += 1;
          }
        });
        editor.enterEditing(p1);
        editor.extendNext();
        expect(identifyChildren(doc.root)).toEqual(['[element:p#p1]']);
        expect(identifyChildren(p1)).toEqual(['[selection]']);

        // act
        editor.getCursor()!.wrap('strong');

        // assert
        expect(identifyChildren(doc.root)).toEqual(['[element:p#p1]']);
        expect(identifyChildren(p1)).toEqual(['[element:strong]']);
        expect(identifyChildren(p1.firstChild)).toEqual(['foo', '[nodeType=3:" "]', 'bar']);
        expect(doc.root.querySelector('.jsed-selection')).toBeNull();
        expect(identify(editor.getCursor()?.getPlace())).toBe('bar');
        expect(editor.nav.getFocus()).toBe(p1.firstChild);
        expect(documentChanges).toBe(1);

        editor.destroy();
      });

      it('wraps a SELECTION containing an OPAQUE', () => {
        // arrange
        const doc = makeRoot(
          '<div id="d1">before <span class="katex" style="display:inline;">x²</span> after</div>'
        );
        const editor = createNullEditor(doc);
        const d1 = byId(doc, 'd1');
        editor.enterEditing(d1);
        editor.extendNext();
        expect(identifyChildren(doc.root)).toEqual(['[element:div#d1]']);
        expect(identifyChildren(d1)).toEqual(['[selection]', 'after']);

        // act
        editor.getCursor()!.wrap('strong');

        // assert
        expect(identifyChildren(d1)).toEqual(['[element:strong]', 'after']);
        expect(identifyChildren(d1.firstChild)).toEqual([
          'before',
          '[nodeType=3:" "]',
          '[opaque:span]',
          '[nodeType=3:" "]'
        ]);
        expect(doc.root.querySelector('.jsed-selection')).toBeNull();

        editor.destroy();
      });
    });

    describe('handleEnter - user initiates editing', () => {
      describe('enterEditing: when user initiates editing...', () => {
        // TODO: should these be in handleEnter ?
        it('places the CURSOR on the first TOKEN when entering editing from a FOCUSABLE', () => {
          // arrange
          const doc = makeRoot(p({ id: 'p1' }, 'foo bar baz'));
          const editor = createNullEditor(doc);

          // act
          const result = editor.enterEditing(byId(doc, 'p1'));

          // assert
          expect(result.isOk()).toBe(true);
          expect(editor.isEditing()).toBe(true);
          expect(editor.getCursor()?.getPlace()?.textContent?.trim()).toBe('foo');

          editor.destroy();
        });

        it('tokenizes the focused LINE and lands on its first TOKEN', () => {
          // arrange
          const doc = makeRoot(p({ id: 'p1' }, 'foo bar baz'));
          const editor = createNullEditor(doc);
          const line = byId(doc, 'p1');

          expect(line.querySelectorAll('.jsed-token')).toHaveLength(0);

          // act
          const result = editor.enterEditing(line);

          // assert
          expect(result.isOk()).toBe(true);
          expect(editor.isEditing()).toBe(true);
          expect(
            Array.from(line.querySelectorAll('.jsed-token')).map((token) => token.textContent)
          ).toEqual(['foo', 'bar', 'baz']);
          expect(identify(editor.getCursor()?.getPlace())).toBe('foo');

          editor.destroy();
        });

        it('entering from a container tokenizes only the candidate LINE, not the whole subtree', () => {
          // arrange
          const doc = makeRoot(
            div(
              { id: 'div1' }, //
              p({ id: 'p1' }, 'foo bar'),
              p({ id: 'p2' }, 'baz qux')
            )
          );
          const editor = createNullEditor(doc);
          const div1 = byId(doc, 'div1');
          const p1 = byId(doc, 'p1');
          const p2 = byId(doc, 'p2');

          expect(div1.querySelectorAll(':scope > .jsed-token')).toHaveLength(0);
          expect(p1.querySelectorAll('.jsed-token')).toHaveLength(0);
          expect(p2.querySelectorAll('.jsed-token')).toHaveLength(0);

          // act
          const result = editor.enterEditing(div1);

          // assert
          expect(result.isOk()).toBe(true);
          expect(editor.isEditing()).toBe(true);
          expect(div1.querySelectorAll(':scope > .jsed-token')).toHaveLength(0);
          expect(
            Array.from(p1.querySelectorAll('.jsed-token')).map((token) => token.textContent)
          ).toEqual(['foo', 'bar']);
          expect(p2.querySelectorAll('.jsed-token')).toHaveLength(0);
          expect(identify(editor.getCursor()?.getPlace())).toBe('foo');

          editor.destroy();
        });

        it('SHALLOW_TOKENIZATION: skips empty LINEs and tokenizes only the first editable LINE', () => {
          // arrange
          const doc = makeRoot(
            div(
              { id: 'div1' },
              p({ id: 'empty-line' }),
              p({ id: 'first-editable-line' }, 'foo bar'),
              p({ id: 'later-line' }, 'baz qux')
            )
          );
          const editor = createNullEditor(doc);
          const div1 = byId(doc, 'div1');
          const emptyLine = byId(doc, 'empty-line');
          const firstEditableLine = byId(doc, 'first-editable-line');
          const laterLine = byId(doc, 'later-line');

          // act
          const result = editor.enterEditing(div1);

          // assert
          expect(result.isOk()).toBe(true);
          expect(editor.isEditing()).toBe(true);
          expect(emptyLine.querySelectorAll('.jsed-token')).toHaveLength(0);
          expect(
            Array.from(firstEditableLine.querySelectorAll('.jsed-token')).map(
              (token) => token.textContent
            )
          ).toEqual(['foo', 'bar']);
          expect(laterLine.querySelectorAll('.jsed-token')).toHaveLength(0);
          expect(identify(editor.getCursor()?.getPlace())).toBe('foo');

          editor.destroy();
        });

        test('if entering on a INLINE_FLOW (em-tag), CURSOR should be set to first child in INLINE_FLOW', () => {
          // arrange
          const doc = makeRoot(
            p(
              { id: 'p1' }, //
              'before ',
              em({ id: 'em1', ...inlineStyleHack }, 'italic'),
              ' after'
            )
          );
          const em1 = byId(doc, 'em1');
          const editor = createNullEditor(doc);

          // act
          const result = editor.enterEditing(em1);

          // assert
          expect(result.isOk()).toBe(true);
          expect(editor.isEditing()).toBe(true);
          expect(editor.getCursor()?.getPlace()).not.toBeNull();
          expect(editor.getCursor()?.getPlace()!.textContent).toEqual('italic');
        });

        test(`if entering on empty INLINE_FLOW (em-tag), don't add CURSOR`, () => {
          // arrange
          const doc = makeRoot(
            p(
              { id: 'p1' }, //
              'before ',
              em({ id: 'em1', ...inlineStyleHack }),
              ' after'
            )
          );
          const em1 = byId(doc, 'em1');
          const editor = createNullEditor(doc);

          // act
          const result = editor.enterEditing(em1);

          // assert
          expect(result.isOk()).toBe(false);
          expect(editor.isEditing()).toBe(false);
        });

        test('if entering on a TOKEN, CURSOR should be set to this TOKEN', () => {
          // arrange
          const doc = makeRoot(
            p(
              { id: 'p1' }, //
              t('before'),
              s(),
              t('middle'),
              s(),
              em({ id: 'em1', ...inlineStyleHack }),
              ' after'
            )
          );
          const p1 = byId(doc, 'p1');
          const middle1 = p1.firstChild?.nextSibling?.nextSibling as HTMLElement;
          expect(middle1?.textContent).toEqual('middle');
          const editor = createNullEditor(doc);

          // act
          const result = editor.enterEditing(middle1!);

          // assert
          expect(result.isOk()).toBe(true);
          expect(editor.isEditing()).toBe(true);
          expect(editor.getCursor()?.getPlace()).not.toBeNull();
          expect(editor.getCursor()?.getPlace()!.textContent).toEqual('middle');
        });
      });
    });

    describe('handleRight', () => {
      it('moves to the next TOKEN in edit mode', () => {
        // arrange
        const doc = makeRoot(p({ id: 'p1' }, 'foo bar'));
        const editor = createNullEditor(doc);
        editor.enterEditing(byId(doc, 'p1'));

        // act
        editor.moveNext();

        // assert
        expect(editor.isEditing()).toBe(true);
        expect(editor.getCursor()?.getPlace()?.textContent?.trim()).toBe('bar');

        editor.destroy();
      });

      it('from the last TOKEN of a LINE enters the next LINE', () => {
        // arrange
        const doc = makeRoot(
          frag(
            p({ id: 'p1' }, 'aaa'), //
            p({ id: 'p2' }, 'bbb ccc')
          )
        );
        const editor = createNullEditor(doc);
        editor.enterEditing(byId(doc, 'p1'));

        // act
        editor.moveNext();

        // assert
        expect(editor.isEditing()).toBe(true);
        expect(identify(editor.getCursor()?.getPlace())).toBe('bbb');

        editor.destroy();
      });

      it('from the last LINE_SIBLING of a LINE enters the next LINE that starts with an OPAQUE', () => {
        // arrange
        const doc = makeRoot(
          frag(
            p({ id: 'p1' }, 'aaa'),
            p({ id: 'p2' }, '<span class="katex" style="display:inline;">x²</span>', ' bbb')
          )
        );
        const editor = createNullEditor(doc);
        editor.enterEditing(byId(doc, 'p1'));

        // act
        editor.moveNext();

        // assert
        expect(editor.isEditing()).toBe(true);
        expect(identify(editor.getCursor()?.getPlace()!)).toBe('[opaque:span]');

        editor.destroy();
      });

      it('stays put at the final LINE of the document', () => {
        // arrange
        const doc = makeRoot(
          frag(
            //
            p({ id: 'p1' }, 'aaa'),
            p({ id: 'p2' }, 'bbb')
          )
        );
        const editor = createNullEditor(doc);
        editor.enterEditing(byId(doc, 'p2'));

        // act
        editor.moveNext();

        // assert
        expect(editor.isEditing()).toBe(true);
        expect(identify(editor.getCursor()?.getPlace())).toBe('bbb');

        editor.destroy();
      });

      it('lands on the first editable LINE_SIBLING beyond the exhausted LINE, not the start of an ancestor LINE', () => {
        // arrange
        const doc = makeRoot(
          div(
            { id: 'outer' },
            p({ id: 'p1' }, 'aaa'),
            div(
              { id: 'wrap', class: 'jsed-cursor-transparent' },
              p({ id: 'p2' }, 'bbb'),
              p({ id: 'p3' }, 'ccc')
            )
          )
        );
        const editor = createNullEditor(doc);
        editor.enterEditing(byId(doc, 'p1'));

        // act
        editor.moveNext();

        // assert
        expect(editor.isEditing()).toBe(true);
        expect(identify(editor.getCursor()?.getPlace())).toBe('bbb');

        editor.destroy();
      });
    });

    describe('handleLeft', () => {
      it('moves to the previous TOKEN in edit mode', () => {
        // arrange
        const doc = makeRoot(p({ id: 'p1' }, 'foo bar baz'));
        const editor = createNullEditor(doc);
        editor.enterEditing(byId(doc, 'p1'));
        editor.moveNext();

        // act
        editor.movePrevious();

        // assert
        expect(editor.isEditing()).toBe(true);
        expect(editor.getCursor()?.getPlace()?.textContent?.trim()).toBe('foo');

        editor.destroy();
      });

      it('from the first TOKEN of a LINE enters the previous LINE', () => {
        // arrange
        const doc = makeRoot(
          frag(
            //
            p({ id: 'p1' }, 'aaa bbb'),
            p({ id: 'p2' }, 'ccc')
          )
        );
        const editor = createNullEditor(doc);
        editor.enterEditing(byId(doc, 'p2'));

        // act
        editor.movePrevious();

        // assert
        expect(editor.isEditing()).toBe(true);
        expect(identify(editor.getCursor()?.getPlace())).toBe('bbb');

        editor.destroy();
      });

      it('from the first TOKEN of a LINE enters the previous LINE that ends with an OPAQUE', () => {
        // arrange
        const doc = makeRoot(
          frag(
            p({ id: 'p1' }, 'aaa ', '<span class="katex" style="display:inline;">x²</span>'),
            p({ id: 'p2' }, 'bbb')
          )
        );
        const editor = createNullEditor(doc);
        editor.enterEditing(byId(doc, 'p2'));
        expect(identify(editor.getCursor()?.getPlace()!)).toBe('bbb');

        // act
        editor.movePrevious();

        // assert
        expect(editor.isEditing()).toBe(true);
        expect(identify(editor.getCursor()?.getPlace()!)).toBe('[opaque:span]');

        editor.destroy();
      });

      it('lands on the last editable LINE_SIBLING beyond the exhausted LINE, not the start of an ancestor LINE', () => {
        // arrange
        const doc = makeRoot(
          div(
            { id: 'outer' },
            div(
              { id: 'wrap', class: 'jsed-cursor-transparent' },
              p({ id: 'p1' }, 'aaa'),
              p({ id: 'p2' }, 'bbb')
            ),
            p({ id: 'p3' }, 'ccc')
          )
        );
        const editor = createNullEditor(doc);
        editor.enterEditing(byId(doc, 'p3'));

        // act
        editor.movePrevious();

        // assert
        expect(editor.isEditing()).toBe(true);
        expect(identify(editor.getCursor()?.getPlace())).toBe('bbb');

        editor.destroy();
      });

      it('from the first paragraph in an opaque container skips the container and continues to something before it', () => {
        // arrange
        const doc = makeRoot(
          frag(
            p({ id: 'before' }, 'zzz'),
            div({ id: 'outer' }, p({ id: 'p1' }, 'aaa'), p({ id: 'p2' }, 'bbb'))
          )
        );
        const editor = createNullEditor(doc);
        editor.enterEditing(byId(doc, 'p1'));

        // act
        editor.movePrevious();

        // assert
        expect(editor.isEditing()).toBe(true);
        expect(identify(editor.getCursor()?.getPlace())).toBe('zzz');

        editor.destroy();
      });

      it('stays put at the first LINE of the document', () => {
        // arrange
        const doc = makeRoot(
          frag(
            //
            p({ id: 'p1' }, 'aaa'),
            p({ id: 'p2' }, 'bbb')
          )
        );
        const editor = createNullEditor(doc);
        editor.enterEditing(byId(doc, 'p1'));

        // act
        editor.movePrevious();

        // assert
        expect(editor.isEditing()).toBe(true);
        expect(identify(editor.getCursor()?.getPlace())).toBe('aaa');

        editor.destroy();
      });

      describe('LOOSE_TEXT', () => {
        it('<loose/> <p/> <loose/>', () => {
          // arrange
          const doc = makeRoot(
            div(
              { id: 'div1' }, //
              'aaa ',
              p({ id: 'p1' }, 'bbb'),
              ' ccc',
              p({ id: 'p2' }, 'ddd')
            )
          );
          const editor = createNullEditor(doc);

          // act + assert
          editor.enterEditing(byId(doc, 'p1'));
          expect(identify(editor.getCursor()?.getPlace())).toBe('bbb');

          editor.movePrevious();
          // This triggers findPreviousLineCandidate to return an untokenized
          // text node 'aaa' but only when tokenizeLooseLinesIn ignored the
          // first LOOSE_LINE ('aaa').
          expect(identify(editor.getCursor()?.getPlace())).toBe('aaa');

          editor.destroy();
        });

        it('<p/> <loose/> <p/>', () => {
          // arrange
          const doc = makeRoot(
            frag(
              p({ id: 'p1' }, 'aaa'), //
              'bbb ccc', // not tokenized, regression here
              p({ id: 'p2' }, 'ddd')
            )
          );
          const editor = createNullEditor(doc);

          // act + assert
          editor.enterEditing(byId(doc, 'p2'));
          expect(editor.isEditing()).toBe(true);
          expect(isToken(editor.getCursor()?.getPlace())).toBe(true);
          expect(identify(editor.getCursor()?.getPlace())).toBe('ddd');

          // Regression here in findPreviousCrossLineTarget.
          // <loose/> never gets tokenized and the current algorithm
          // doesn't detect tokens.
          editor.movePrevious();
          expect(isToken(editor.getCursor()?.getPlace())).toBe(true);
          expect(identify(editor.getCursor()?.getPlace())).toBe('ccc');

          editor.movePrevious();
          expect(isToken(editor.getCursor()?.getPlace())).toBe(true);
          expect(identify(editor.getCursor()?.getPlace())).toBe('bbb');

          editor.movePrevious();
          expect(editor.getCursor()?.getPlace()?.innerText).toBe('aaa');

          editor.destroy();
        });

        it('<loose/> <p/> <loose/> <p/> - requires findPreviousLineCandidate to look for loose text nodes', () => {
          // arrange
          const doc = makeRoot(
            div(
              { id: 'div1' }, //
              'aaa ',
              p({ id: 'p1' }, 'bbb'),
              ' ccc',
              p({ id: 'p2' }, 'ddd')
            )
          );
          const editor = createNullEditor(doc);

          // act + assert
          editor.enterEditing(byId(doc, 'p2'));
          expect(identify(editor.getCursor()?.getPlace())).toBe('ddd');

          editor.movePrevious();
          expect(identify(editor.getCursor()?.getPlace())).toBe('ccc');

          editor.movePrevious();
          expect(identify(editor.getCursor()?.getPlace())).toBe('bbb');

          editor.movePrevious();
          expect(isToken(editor.getCursor()?.getPlace())).toBe(true);
          expect(identify(editor.getCursor()?.getPlace())).toBe('aaa');

          editor.destroy();
        });

        it('div boundary - requires findPreviousLineCandidate to look for loose text nodes', () => {
          // arrange
          const doc = makeRoot(
            frag(
              div(
                { id: 'div1' }, //
                'aaa ',
                p({ id: 'p1' }, 'bbb'),
                ' ccc'
              ),
              div(
                { id: 'div2' }, //
                'ddd ',
                p({ id: 'p2' }, 'eee')
              )
            )
          );
          const editor = createNullEditor(doc);

          // act + assert
          editor.enterEditing(byId(doc, 'p2'));
          expect(identify(editor.getCursor()?.getPlace())).toBe('eee');

          editor.movePrevious();
          expect(identify(editor.getCursor()?.getPlace())).toBe('ddd');

          editor.movePrevious();
          // Key regression here - something about the div boundary between div1 and div2.
          expect(identify(editor.getCursor()?.getPlace())).toBe('ccc');

          editor.movePrevious();
          expect(identify(editor.getCursor()?.getPlace())).toBe('bbb');

          editor.movePrevious();
          expect(identify(editor.getCursor()?.getPlace())).toBe('aaa');

          editor.destroy();
        });
      });
    });

    describe('handleExit', () => {
      it('leaves edit mode and returns to view mode', () => {
        // arrange
        const doc = makeRoot(p({ id: 'p1' }, 'foo bar'));
        const editor = createNullEditor(doc);
        editor.start();
        const p1 = byId(doc, 'p1');
        editor.enterEditing(p1);

        // act
        editor.handleExit();

        // assert
        expect(editor.isEditing()).toBe(false);
        expect(editor.nav.getFocus()).toBe(p1);

        editor.destroy();
      });

      it('cancels a forward-extended selection and lands the CURSOR on the head (stays in edit mode)', () => {
        // arrange
        const doc = makeRoot(p({ id: 'p1' }, 'foo bar baz'));
        const editor = Editor.createNull({
          document: doc,
          userInput: Controller.createNull().input
        });
        editor.enterEditing(byId(doc, 'p1'));
        editor.extendNext(); // head: bar
        editor.extendNext(); // head: baz

        // act
        editor.handleExit();

        // assert
        expect(editor.isEditing()).toBe(true);
        expect(identify(editor.getCursor()?.getPlace())).toBe('baz');
        expect(doc.root.querySelectorAll('.jsed-selection').length).toBe(0);

        editor.destroy();
      });

      it('cancels a backward-extended selection and lands the CURSOR on the head', () => {
        // arrange
        const doc = makeRoot(p({ id: 'p1' }, 'foo bar baz'));
        const editor = Editor.createNull({
          document: doc,
          userInput: Controller.createNull().input
        });
        editor.enterEditing(byId(doc, 'p1'));
        editor.moveNext(); // cursor: bar
        editor.moveNext(); // cursor: baz
        editor.extendPrevious(); // head: bar
        editor.extendPrevious(); // head: foo

        // act
        editor.handleExit();

        // assert
        expect(editor.isEditing()).toBe(true);
        expect(identify(editor.getCursor()?.getPlace())).toBe('foo');
        expect(doc.root.querySelectorAll('.jsed-selection').length).toBe(0);

        editor.destroy();
      });

      it('next-extended + handleRight → CURSOR lands on head (forward end)', () => {
        // arrange
        const doc = makeRoot(p({ id: 'p1' }, 'foo bar baz'));
        const editor = Editor.createNull({
          document: doc,
          userInput: Controller.createNull().input
        });
        editor.enterEditing(byId(doc, 'p1'));
        editor.extendNext(); // head: bar
        editor.extendNext(); // head: baz

        // act
        editor.moveNext();

        // assert
        expect(editor.isEditing()).toBe(true);
        expect(identify(editor.getCursor()?.getPlace())).toBe('baz');
        expect(doc.root.querySelectorAll('.jsed-selection').length).toBe(0);

        editor.destroy();
      });

      it('next-extended + handleLeft → CURSOR lands on anchor (start)', () => {
        // arrange
        const doc = makeRoot(p({ id: 'p1' }, 'foo bar baz'));
        const editor = Editor.createNull({
          document: doc,
          userInput: Controller.createNull().input
        });
        editor.enterEditing(byId(doc, 'p1'));
        editor.extendNext();
        editor.extendNext();

        // act
        editor.movePrevious();

        // assert
        expect(editor.isEditing()).toBe(true);
        expect(identify(editor.getCursor()?.getPlace())).toBe('foo');
        expect(doc.root.querySelectorAll('.jsed-selection').length).toBe(0);

        editor.destroy();
      });

      it('previous-extended + handleLeft → CURSOR lands on head (backward end)', () => {
        // arrange
        const doc = makeRoot(p({ id: 'p1' }, 'foo bar baz'));
        const editor = Editor.createNull({
          document: doc,
          userInput: Controller.createNull().input
        });
        editor.enterEditing(byId(doc, 'p1'));
        editor.moveNext();
        editor.moveNext(); // cursor: baz
        editor.extendPrevious(); // head: bar
        editor.extendPrevious(); // head: foo

        // act
        editor.movePrevious();

        // assert
        expect(editor.isEditing()).toBe(true);
        expect(identify(editor.getCursor()?.getPlace())).toBe('foo');
        expect(doc.root.querySelectorAll('.jsed-selection').length).toBe(0);

        editor.destroy();
      });

      it('previous-extended + handleRight → CURSOR lands on anchor (start)', () => {
        // arrange
        const doc = makeRoot(p({ id: 'p1' }, 'foo bar baz'));
        const editor = Editor.createNull({
          document: doc,
          userInput: Controller.createNull().input
        });
        editor.enterEditing(byId(doc, 'p1'));
        editor.moveNext();
        editor.moveNext(); // cursor: baz
        editor.extendPrevious();
        editor.extendPrevious();

        // act
        editor.moveNext();

        // assert
        expect(editor.isEditing()).toBe(true);
        expect(identify(editor.getCursor()?.getPlace())).toBe('baz');
        expect(doc.root.querySelectorAll('.jsed-selection').length).toBe(0);

        editor.destroy();
      });

      it('exits editing when there is no selection', () => {
        // arrange
        const doc = makeRoot(p({ id: 'p1' }, 'foo bar'));
        const editor = Editor.createNull({
          document: doc,
          userInput: Controller.createNull().input
        });
        const p1 = byId(doc, 'p1');
        editor.enterEditing(p1);
        editor.extendNext();
        editor.handleExit(); // cancels selection
        expect(editor.isEditing()).toBe(true);

        // act — second handleExit now exits editing
        editor.handleExit();

        // assert
        expect(editor.isEditing()).toBe(false);
        expect(editor.nav.getFocus()).toBe(p1);

        editor.destroy();
      });
    });
  });

  describe('Scrolling', () => {
    describe('revealActiveTarget (edit mode) - user scrolls into view', () => {
      it('centers the current TOKEN in edit mode', () => {
        // arrange
        const doc = makeRoot(p({ id: 'p1' }, 'foo bar'), {
          viewportScrollerOpts: {
            getElementRect: (el) =>
              el.classList.contains('jsed-token-focus')
                ? {
                    top: 0,
                    left: 0,
                    bottom: 20,
                    right: 40,
                    width: 40,
                    height: 20
                  }
                : undefined
          }
        });
        const editor = createNullEditor(doc);
        editor.enterEditing(byId(doc, 'p1'));
        const token = editor.getCursor()?.getPlace() as HTMLElement;
        const scrollRequests = doc.viewportScroller.trackScrollRequests();
        scrollRequests.data.length = 0;

        // act
        const revealed = editor.scrollActiveTargetIntoView();

        // assert
        expect(revealed).toBe(true);
        expect(scrollRequests.data).toEqual([
          {
            element: token,
            options: {
              block: 'center',
              inline: 'nearest',
              behavior: 'smooth'
            }
          }
        ]);

        editor.destroy();
      });
    });

    describe('auto-scroll on cursor move (edit mode)', () => {
      it('scrolls a hidden LINE_SIBLING into view when the CURSOR moves onto it', () => {
        // arrange
        const doc = makeRoot(p({ id: 'p1' }, 'hello world'), {
          viewportScrollerOpts: {
            getElementRect: (el) =>
              el.textContent?.trim() === 'world'
                ? {
                    top: 0,
                    left: -10,
                    bottom: 10,
                    right: 10,
                    width: 20,
                    height: 10
                  }
                : undefined
          }
        });
        const editor = createNullEditor(doc);
        editor.enterEditing(byId(doc, 'p1'));
        const scrollRequests = doc.viewportScroller.trackScrollRequests();
        scrollRequests.data.length = 0;

        // act
        editor.moveNext();

        // assert
        expect(scrollRequests.data).toEqual([
          {
            element: editor.getCursor()?.getPlace(),
            options: {
              block: 'nearest',
              inline: 'nearest',
              behavior: 'smooth'
            }
          }
        ]);

        editor.destroy();
      });
    });

    describe('revealActiveTarget (view mode) - user scrolls into view', () => {
      it('aligns an oversized FOCUSABLE to the top of the viewport', () => {
        // arrange
        const doc = makeRoot(p({ id: 'p1' }, 'foo bar'), {
          viewportScrollerOpts: {
            getElementRect: (el) =>
              el.id === 'p1'
                ? {
                    top: 0,
                    left: 0,
                    bottom: 818,
                    right: 100,
                    width: 100,
                    height: 818
                  }
                : undefined
          }
        });
        const editor = createNullEditor(doc);
        editor.start();
        const p1 = byId(doc, 'p1');
        const scrollRequests = doc.viewportScroller.trackScrollRequests();
        scrollRequests.data.length = 0;

        // act
        const revealed = editor.scrollActiveTargetIntoView();

        // assert
        expect(revealed).toBe(true);
        expect(scrollRequests.data).toEqual([
          {
            element: p1,
            options: {
              block: 'start',
              inline: 'nearest',
              behavior: 'smooth'
            }
          }
        ]);

        editor.destroy();
      });
    });
  });

  describe('User types - input handling', () => {
    async function createEditorFixture(params?: { html?: string }) {
      const doc = makeRoot(params?.html ?? p({ id: 'p1' }, 'foo'));
      const line = byId(doc, 'p1');
      const firstToken = Tokenizer.createNull(doc.root).tokenizeLineAt(line);
      if (!firstToken) {
        throw new Error('expected first token');
      }
      const ctl = Controller.createNull();
      const userInput = ctl.input;
      await userInput.setInputValue(getValue(firstToken));
      const editor = Editor.createNull({
        document: doc,
        userInput
      });
      editor.enterEditing(line);

      return { ctl, doc, editor, line, userInput };
    }

    function getTokenValues(line: HTMLElement) {
      return Array.from(line.querySelectorAll('.jsed-token')).map((token) => token.textContent);
    }

    test('"foo|" => "foo |" => "foo b|" ==> "b|": inserts new token after foo with space between', async () => {
      // arrange
      const { editor, line, userInput } = await createEditorFixture({
        html: p({ id: 'p1' }, 'foo')
      });
      // handleCursorChange asynchronously selects the whole token text
      await userInput.setCaret(3);
      expect(userInput.getRange()).toEqual([3, 3]); // verify

      // act: user types space at the end of "foo"
      await userInput.typeText(' ');

      // act: then types "b"
      await userInput.typeText('b');

      // assert
      expect(getTokenValues(line)).toEqual(['foo', 'b']);
      expect(identify(editor.getCursor()?.getPlace())).toBe('b');
      expect(userInput.getInputValue()).toBe('b');
    });

    test('"foo bar" with "foo|" => "foo |" => "foo c|" ==> "c|": inserts a new token between foo and bar', async () => {
      // arrange
      const { editor, line, userInput } = await createEditorFixture({
        html: p({ id: 'p1' }, 'foo bar')
      });
      await userInput.setCaret(3);

      // act
      await userInput.typeText(' ');
      await userInput.typeText('c');

      // assert
      expect(getTokenValues(line)).toEqual(['foo', 'c', 'bar']);
      const [firstToken, secondToken, thirdToken] = Array.from(
        line.querySelectorAll('.jsed-token')
      );
      expect(firstToken?.nextSibling?.nodeType).toBe(Node.TEXT_NODE);
      expect(firstToken?.nextSibling?.textContent).toBe(' ');
      expect(firstToken?.nextSibling?.nextSibling).toBe(secondToken);
      expect(secondToken?.nextSibling?.nodeType).toBe(Node.TEXT_NODE);
      expect(secondToken?.nextSibling?.textContent).toBe(' ');
      expect(secondToken?.nextSibling?.nextSibling).toBe(thirdToken);
      expect(identify(editor.getCursor()?.getPlace())).toBe('c');
      expect(userInput.getInputValue()).toBe('c');
    });

    test('"[foo]" => "foo|" => "foo |" => "[bar]": space cycles append, insert-after, next token', async () => {
      // arrange
      const { editor, line, userInput } = await createEditorFixture({
        html: p({ id: 'p1' }, 'foo bar')
      });
      await userInput.selectRange(0, 3);

      // act
      await userInput.typeText(' ');

      // assert
      expect(getTokenValues(line)).toEqual(['foo', 'bar']);
      expect(identify(editor.getCursor()?.getPlace())).toBe('foo');
      expect(editor.getCursor()?.isAppend()).toBe(true);
      expect(userInput.getInputValue()).toBe('foo');
      expect(userInput.getRange()).toEqual([3, 3]);

      // act
      await userInput.typeText(' ');

      // assert
      expect(getTokenValues(line)).toEqual(['foo', 'bar']);
      expect(identify(editor.getCursor()?.getPlace())).toBe('foo');
      expect(editor.getCursor()?.isInsertingAfter()).toBe(true);
      expect(userInput.getInputValue()).toBe('foo ');
      expect(userInput.getRange()).toEqual([4, 4]);

      // act
      await userInput.typeText(' ');

      // assert
      expect(getTokenValues(line)).toEqual(['foo', 'bar']);
      expect(identify(editor.getCursor()?.getPlace())).toBe('bar');
      expect(userInput.getInputValue()).toBe('bar');
    });

    test.skip('"foo|" => "foo |" ==> "[bar]": moves to the next token and keeps a space boundary', async () => {
      // arrange
      const { editor, line, userInput } = await createEditorFixture({
        html: p({ id: 'p1' }, 'foo bar')
      });
      await userInput.setCaret(3);

      // act
      await userInput.typeText(' ');

      // assert
      expect(getTokenValues(line)).toEqual(['foo', 'bar']);
      const [firstToken, secondToken] = Array.from(line.querySelectorAll('.jsed-token'));
      expect(firstToken?.nextSibling?.nodeType).toBe(Node.TEXT_NODE);
      expect(firstToken?.nextSibling?.textContent).toBe(' ');
      expect(firstToken?.nextSibling?.nextSibling).toBe(secondToken);
      expect(identify(editor.getCursor()?.getPlace())).toBe('bar');
      expect(userInput.getInputValue()).toBe('bar');
      expect(userInput.getRange()).toEqual([0, 3]);
    });

    test.skip('"foo|" => "foo |" inside collapsed inline wrappers creates a boundary space before moving to "[bar]"', async () => {
      // arrange
      const { editor, line, userInput } = await createEditorFixture({
        html: '<p id="p1"><em>foo</em><strong>bar</strong><u>baz</u></p>'
      });
      await userInput.setCaret(3);

      // act
      await userInput.typeText(' ');

      // assert
      const em = line.querySelector('em');
      const strong = line.querySelector('strong');
      expect(em?.nextSibling?.nodeType).toBe(Node.TEXT_NODE);
      expect(em?.nextSibling?.textContent).toBe(' ');
      expect(em?.nextSibling?.nextSibling).toBe(strong);
      expect(identify(editor.getCursor()?.getPlace())).toBe('bar');
      expect(userInput.getInputValue()).toBe('bar');
      expect(userInput.getRange()).toEqual([0, 3]);
    });

    test('"[foo]" => "|": deletes the token', async () => {
      // arrange
      const { line, userInput } = await createEditorFixture({
        html: p({ id: 'p1' }, 'foo')
      });
      await userInput.selectRange(0, 3);

      // act
      await userInput.typeText('');

      // assert
      expect(identifyChildren(line)).toEqual(['[anchor]', 'd("foo")']);
      expect(userInput.getInputValue()).toBe('');
    });

    test('"|foo" => " |foo" ==> "| foo" => "b| foo" ==> "b|": inserts new token before foo with space between', async () => {
      // arrange
      const { editor, line, userInput } = await createEditorFixture({
        html: p({ id: 'p1' }, 'foo')
      });
      await userInput.setCaret(0);

      // act
      await userInput.typeText(' ');
      await userInput.typeText('b');

      // assert
      expect(getTokenValues(line)).toEqual(['b', 'foo']);
      expect(identify(editor.getCursor()?.getPlace())).toBe('b');
      expect(userInput.getInputValue()).toBe('b');
    });

    // TODO: is this still a valid scenario?
    test.skip('"|foo" => "b|foo" ==> "b |foo" ==> "b|": inserts new token before foo with space between', async () => {
      // arrange
      const { editor, line, userInput } = await createEditorFixture({
        html: p({ id: 'p1' }, 'foo')
      });
      await userInput.setCaret(0);

      // act
      await userInput.typeText('b');
      await userInput.typeText(' ');

      // assert
      expect(getTokenValues(line)).toEqual(['b', 'foo']);
      const [firstToken, secondToken] = Array.from(line.querySelectorAll('.jsed-token'));
      expect(firstToken?.nextSibling?.nodeType).toBe(Node.TEXT_NODE);
      expect(firstToken?.nextSibling?.textContent).toBe(' ');
      expect(firstToken?.nextSibling?.nextSibling).toBe(secondToken);
      expect(identify(editor.getCursor()?.getPlace())).toBe('b');
      expect(userInput.getInputValue()).toBe('b');
    });

    test('"fo|o" => " fo |o" ==> "[o]": splits at the cursor and prefers the trailing TOKEN with a space in-between', async () => {
      // arrange
      const { editor, line, userInput } = await createEditorFixture({
        html: p({ id: 'p1' }, 'foo')
      });
      await userInput.setCaret(2);

      // act
      await userInput.typeText(' ');

      // assert
      expect(getTokenValues(line)).toEqual(['fo', 'o']);
      const [firstToken, secondToken] = Array.from(line.querySelectorAll('.jsed-token'));
      expect(firstToken?.nextSibling?.nodeType).toBe(Node.TEXT_NODE);
      expect(firstToken?.nextSibling?.textContent).toBe(' ');
      expect(firstToken?.nextSibling?.nextSibling).toBe(secondToken);
      expect(identify(editor.getCursor()?.getPlace())).toBe('o');
      expect(userInput.getInputValue()).toBe('o');
    });
  });

  /**
   * SYNTACTIC_SPLIT — punctuation becomes its own TOKEN as the user types, the
   * same way whitespace already does. The difference is that no SEPARATOR goes
   * between the resulting TOKEN's, so `foo-bar` still renders as one word.
   */
  describe('User types punctuation - SYNTACTIC_SPLIT', () => {
    async function createEditorFixture(params?: { html?: string }) {
      const doc = makeRoot(params?.html ?? p({ id: 'p1' }, 'foo'));
      const line = byId(doc, 'p1');
      const userInput = Controller.createNull().input;
      const editor = Editor.createNull({ document: doc, userInput });
      editor.enterEditing(line);
      return { doc, editor, line, userInput };
    }

    function getTokenValues(line: HTMLElement) {
      return Array.from(line.querySelectorAll('.jsed-token')).map((token) => token.textContent);
    }

    function lineText(line: HTMLElement) {
      return line.textContent;
    }

    /** `enterEditing` syncs the input asynchronously. */
    function settle() {
      return new Promise((resolve) => setTimeout(resolve, 0));
    }

    it('splits at a hyphen as the user types, with no SEPARATOR between', async () => {
      // arrange
      const { editor, line, userInput } = await createEditorFixture();
      await userInput.setCaret(3);

      // act
      await userInput.typeText('-');
      await userInput.typeText('b');
      await userInput.typeText('a');
      await userInput.typeText('r');

      // assert
      expect(getTokenValues(line)).toEqual(['foo', '-', 'bar']);
      expect(lineText(line)).toBe('foo-bar');
      expect(identify(editor.getCursor()?.getPlace())).toBe('bar');
      expect(userInput.getInputValue()).toBe('bar');
    });

    it('reads existing text the same way it types it', async () => {
      // arrange, act
      const { line } = await createEditorFixture({ html: p({ id: 'p1' }, 'foo-bar') });

      // assert
      expect(getTokenValues(line)).toEqual(['foo', '-', 'bar']);
      expect(lineText(line)).toBe('foo-bar');
    });

    it('keeps a SEPARATOR where the user typed a space', async () => {
      // arrange
      const { line } = await createEditorFixture({ html: p({ id: 'p1' }, 'lie, he said') });

      // assert
      expect(getTokenValues(line)).toEqual(['lie', ',', 'he', 'said']);
      expect(lineText(line)).toBe('lie, he said');
    });

    it('does not split an apostrophe', async () => {
      // arrange
      const { line } = await createEditorFixture({ html: p({ id: 'p1' }, "don't stop") });

      // assert
      expect(getTokenValues(line)).toEqual(["don't", 'stop']);
    });

    it('splits when punctuation is typed into the middle of a TOKEN', async () => {
      // arrange
      const { line, userInput } = await createEditorFixture({
        html: p({ id: 'p1' }, 'foobar')
      });
      await settle();
      await userInput.setCaret(3);

      // act
      await userInput.typeText('-');

      // assert: no `decideInputIntent` case needed — this is `rewrite-current`
      expect(getTokenValues(line)).toEqual(['foo', '-', 'bar']);
      expect(lineText(line)).toBe('foo-bar');
    });

    it('splits when punctuation is typed at the start of a TOKEN', async () => {
      // arrange
      const { line, userInput } = await createEditorFixture({
        html: p({ id: 'p1' }, 'foobar')
      });
      await settle();
      await userInput.setCaret(0);

      // act
      await userInput.typeText('-');

      // assert
      expect(getTokenValues(line)).toEqual(['-', 'foobar']);
      expect(lineText(line)).toBe('-foobar');
    });

    it('undoes a TYPING_RUN in one step, across the split', async () => {
      // arrange
      const { editor, line, userInput } = await createEditorFixture({
        html: p({ id: 'p1' }, 'X')
      });
      await settle();

      // act: type over the TOKEN, then a space, then another word
      for (const ch of 'foo-bar') await userInput.typeText(ch);
      await userInput.typeText(' ');
      for (const ch of 'baz') await userInput.typeText(ch);

      // assert
      expect(getTokenValues(line)).toEqual(['foo', '-', 'bar', 'baz']);

      // act
      editor.undo();

      // assert: the second TYPING_RUN goes as one step
      expect(identifyChildren(line)).toEqual(['foo', '-', 'bar', '[deleted-space]', 'd("baz")']);

      // act
      editor.undo();

      // assert: so does the first, and every TOKEN it created is a tombstone —
      // nothing is stranded without a record.
      expect(identifyChildren(line)).toEqual([
        'X',
        'd("-")',
        'd("bar")',
        '[deleted-space]',
        'd("baz")'
      ]);
      expect(editor.canUndo()).toBe(false);

      // act
      editor.redo();
      editor.redo();

      // assert
      expect(getTokenValues(line)).toEqual(['foo', '-', 'bar', 'baz']);
    });

    describe('a space at a SYNTACTIC_SPLIT boundary: "abc.def"', () => {
      async function setup(on: string, caret: 'start' | 'end') {
        const fixture = await createEditorFixture({ html: p({ id: 'p1' }, 'abc.def') });
        await settle();
        const token = findTokenByText(fixture.line, on);
        fixture.editor.getCursor()!.place(token);
        await settle();
        await fixture.userInput.setCaret(caret === 'start' ? 0 : on.length);
        let documentChanges = 0;
        fixture.editor.eventsEmitter.subscribe({
          onDocumentChange: () => {
            documentChanges += 1;
          }
        });
        return { ...fixture, documentChanges: () => documentChanges };
      }

      /** The line's text without IGNORABLE's: what a save would write. */
      function savedText(line: HTMLElement) {
        const copy = line.cloneNode(true) as HTMLElement;
        copy.querySelectorAll(`.${JSED_IGNORE_CLASS}`).forEach((el) => el.remove());
        return copy.textContent;
      }

      it('the space changes nothing until moving on keeps it: "abc. def"', async () => {
        // arrange
        const { editor, line, userInput, documentChanges } = await setup('.', 'end');

        // act
        await userInput.typeText(' ');

        // assert
        expect(savedText(line)).toBe('abc.def');
        expect(editor.canUndo()).toBe(false);
        expect(documentChanges()).toBe(0);

        // act
        editor.getCursor()!.moveNext();

        // assert
        expect(savedText(line)).toBe('abc. def');
        expect(documentChanges()).toBe(1);

        // act
        editor.undo();

        // assert
        expect(savedText(line)).toBe('abc.def');
        expect(editor.canUndo()).toBe(false);
      });

      it('typing a word after the space gives "abc. X def", and one undo restores "abc.def"', async () => {
        // arrange
        const { editor, line, userInput, documentChanges } = await setup('.', 'end');

        // act
        await userInput.typeText(' ');
        await userInput.typeText('X');

        // assert
        expect(savedText(line)).toBe('abc. X def');
        expect(documentChanges()).toBeGreaterThan(0);

        // act
        editor.undo();

        // assert
        expect(savedText(line)).toBe('abc.def');
        expect(editor.canUndo()).toBe(false);
      });
    });

    it('undo after a split restores the original TOKEN', async () => {
      // arrange
      const { editor, line, userInput } = await createEditorFixture();
      await userInput.setCaret(3);

      // act
      await userInput.typeText('-');

      // assert
      expect(identifyChildren(line)).toEqual(['foo', '-']);

      // act
      editor.undo();

      // assert: the split TOKEN becomes a tombstone, so the LINE reads `foo`
      // again. It stays in the DOM to be resurrected by redo, and `serialize`
      // strips it.
      expect(identifyChildren(line)).toEqual(['foo', 'd("-")']);
      expect(editor.serialize()).not.toContain('-');

      // act
      editor.redo();

      // assert
      expect(identifyChildren(line)).toEqual(['foo', '-']);
    });
  });

  /**
   * Typing while a selection is active should replace the whole selection
   * with a single new TOKEN positioned where the head was. Tiered from
   * easy to hard:
   *   1. single-LINE full selection  → one TOKEN, rest removed
   *   2. single-LINE partial         → selected removed, rest intact
   *   3. INLINE_FLOW fully consumed  → em-tag removed when emptied
   *   4. cross-LINE with one empty   → p-tag removed when emptied
   *
   * All four currently fail — typing acts only on the anchor TOKEN.
   */
  describe('User types over a selection', () => {
    async function setupWithDoc(doc: ReturnType<typeof makeRoot>, seed: HTMLElement) {
      const userInput = Controller.createNull().input;
      const editor = Editor.createNull({ document: doc, userInput });
      editor.enterEditing(seed);
      return { editor, userInput };
    }

    test('type over selection - replace all / extendNext', async () => {
      // arrange: p(foo bar baz), select all three tokens forward
      const doc = makeRoot(p({ id: 'p1' }, 'foo bar baz'));
      const p1 = byId(doc, 'p1');
      const { editor, userInput } = await setupWithDoc(doc, p1);
      editor.extendNext(); // head: bar
      editor.extendNext(); // head: baz

      // act: user types over the selection
      await userInput.typeText('x');

      // assert
      expect(identifyChildren(p1)).toEqual([
        'x',
        'd("foo")',
        '[deleted-space]',
        'd("bar")',
        '[deleted-space]',
        'd("baz")'
      ]);
      expect(identify(editor.getCursor()?.getPlace())).toBe('x');
      expect(doc.root.querySelectorAll('.jsed-selection').length).toBe(0);
      // Input value reflects what the user typed — handleCursorChange must
      // not clobber it with the head TOKEN's pre-rewrite value.
      expect(userInput.getInputValue()).toBe('x');

      editor.destroy();
    });

    test('type over selection - partial extendNext', async () => {
      // arrange: p(foo bar baz), anchor=foo, head=bar
      const doc = makeRoot(p({ id: 'p1' }, 'foo bar baz'));
      const p1 = byId(doc, 'p1');
      const { editor, userInput } = await setupWithDoc(doc, p1);
      editor.extendNext(); // head: bar

      // act
      await userInput.typeText('x');

      // assert: 'foo' and 'bar' gone, 'x' lands where bar was, 'baz' intact
      expect(identifyChildren(p1)).toEqual([
        'x',
        '[nodeType=3:" "]',
        'd("foo")',
        '[deleted-space]',
        'd("bar")',
        '[deleted-space]',
        'baz'
      ]);
      expect(identify(editor.getCursor()?.getPlace())).toBe('x');
      expect(doc.root.querySelectorAll('.jsed-selection').length).toBe(0);

      editor.destroy();
    });

    test('type over selection - INLINE_FLOW extendNext', async () => {
      // arrange
      const doc = makeRoot(
        p(
          { id: 'p1' }, //
          'aa ',
          em(
            { ...inlineStyleHack, id: 'em1' }, //
            'bb cc'
          ),
          ' dd'
        )
      );
      const p1 = byId(doc, 'p1');
      const em1 = byId(doc, 'em1');
      const { editor, userInput } = await setupWithDoc(doc, p1);
      editor.extendNext(); // aa -> bb
      editor.extendNext(); // bb -> cc
      expect(identifyChildren(p1)).toEqual([
        '[selection]',
        '[element:em#em1]',
        '[nodeType=3:" "]',
        'dd'
      ]);
      expect(identifyChildren(p1.firstChild)).toEqual([
        'aa', //
        '[nodeType=3:" "]'
      ]);
      expect(identifyChildren(em1)).toEqual([
        '[selection]' //
      ]);

      // act
      await userInput.typeText('x');

      // assert
      expect(identifyChildren(p1)).toEqual([
        'x',
        'd("aa")',
        '[deleted-space]',
        '[deleted-element]',
        '[nodeType=3:" "]',
        'dd'
      ]);
      expect(identify(editor.getCursor()?.getPlace())).toBe('x');

      editor.destroy();
    });

    test('type over selection - cross-LINE extendNext', async () => {
      // arrange: p1(foo bar) + p2(baz qux). Anchor=foo (in p1); forward
      // extension to baz crosses into p2. Selection = [foo, bar, baz].
      // Standard text-editor UX: typing lands where the selection STARTED
      // (p1). p1's tokens are all in the selection but p1 survives because
      // it hosts the new TOKEN; p2 is partial so qux remains.
      const doc = makeRoot(
        frag(
          p({ id: 'p1' }, 'foo bar'), //
          p({ id: 'p2' }, 'baz qux')
        )
      );
      const p1 = byId(doc, 'p1');
      const p2 = byId(doc, 'p2');
      const { editor, userInput } = await setupWithDoc(doc, p1);
      editor.extendNext(); // head: bar
      editor.extendNext(); // head: baz (crossed into p2)
      expect(identifyChildren(p1)).toEqual([
        '[selection]' //
      ]);
      expect(identifyChildren(p2)).toEqual([
        '[selection]', //
        'qux'
      ]);

      // act
      await userInput.typeText('x');

      // assert
      expect(identifyChildren(doc.root)).toEqual([
        '[element:p#p1]', //
        '[element:p#p2]'
      ]);
      expect(identifyChildren(p1)).toEqual([
        'x', //
        '[deleted-space]',
        'd("foo")',
        '[deleted-space]',
        'd("bar")'
      ]);
      expect(identifyChildren(p2)).toEqual([
        'd("baz")',
        '[deleted-space]',
        'qux' //
      ]);
      expect(identify(editor.getCursor()?.getPlace())).toBe('x');

      editor.destroy();
    });
  });

  describe('delete a SELECTION that covers the last LINE_SIBLINGs', () => {
    function startEditor(html: string) {
      const doc = makeRoot(html);
      const editor = createNullEditor(doc);
      editor.start();
      return { doc, editor };
    }
    const alive = (doc: JsedDocument, editor: Editor) =>
      doc.root.contains(editor.nav.getFocus()) && editor.getCursor()!.getPlace().isConnected;
    // Delete, then undo / redo / undo; returns serializations after each step.
    function deleteAndReplay(doc: JsedDocument, editor: Editor) {
      editor.getCursor()!.delete();
      expect(alive(doc, editor)).toBe(true);
      const deleted = editor.serialize();
      editor.undo();
      expect(alive(doc, editor)).toBe(true);
      const undone = editor.serialize();
      editor.redo();
      expect(alive(doc, editor)).toBe(true);
      const redone = editor.serialize();
      editor.undo();
      expect(alive(doc, editor)).toBe(true);
      return { deleted, undone, redone, undoneAgain: editor.serialize() };
    }

    test('only an ANCHOR: keeps the container, undo / redo / undo', () => {
      // arrange
      const { doc, editor } = startEditor('<p></p>');
      const p1 = doc.root.querySelector('p')!;
      editor.enterEditing();
      editor.extendNext();

      // act
      const r = deleteAndReplay(doc, editor);

      // assert
      expect(p1.isConnected).toBe(true);
      expect(alive(doc, editor)).toBe(true);
      expect(r.redone).toBe(r.deleted);
      expect(r.undoneAgain).toBe(r.undone);
      editor.destroy();
    });

    test('only an ANCHOR: repeated delete is a no-op, nothing to undo', () => {
      // arrange
      const { doc, editor } = startEditor('<p></p>');
      const anchor = doc.root.querySelector('p')!.firstElementChild;
      editor.enterEditing();

      // act
      editor.extendPrevious();
      editor.handleDelete();
      editor.extendPrevious();
      editor.handleDelete();

      // assert
      expect(editor.canUndo()).toBe(false);
      expect(doc.root.querySelectorAll('.jsed-deleted')).toHaveLength(0);
      expect(doc.root.querySelectorAll('.jsed-selection')).toHaveLength(0);
      expect(doc.root.querySelector('p')!.firstElementChild).toBe(anchor);
      editor.destroy();
    });

    test('<p><em>one</em></p>: leading ANCHOR delete is a no-op, nothing to undo', () => {
      // arrange
      const doc = makeRoot('<p><em style="display: inline">one</em></p>');
      const editor = createNullEditor(doc);
      editor.start();
      const anchor = doc.root.querySelector('p')!.firstElementChild as HTMLElement;
      editor.enterEditing(anchor);

      // act
      editor.extendPrevious();
      editor.getCursor()!.delete();
      editor.extendPrevious();
      editor.handleDelete();

      // assert
      expect(editor.canUndo()).toBe(false);
      expect(doc.root.querySelectorAll('.jsed-deleted')).toHaveLength(0);
      expect(doc.root.querySelectorAll('.jsed-selection')).toHaveLength(0);
      expect(doc.root.querySelector('p')!.firstElementChild).toBe(anchor);
      editor.destroy();
    });

    test('<p></p><p>two</p>: backward over first ANCHOR lands on two', () => {
      // arrange
      const { doc, editor } = startEditor('<p></p><p>two</p>');
      const [, p2] = Array.from(doc.root.querySelectorAll('p'));
      editor.handleEnter();
      editor.extendPrevious();

      // act
      const r = deleteAndReplay(doc, editor);

      // assert
      expect(r.deleted).toContain('two');
      expect(r.redone).toBe(r.deleted);
      expect(r.undoneAgain).toBe(r.undone);
      expect(p2.isConnected).toBe(true);
      expect(alive(doc, editor)).toBe(true);
      editor.destroy();
    });

    test('<p>one</p><p>two</p>: both paragraphs backward leaves an ANCHOR seat', () => {
      // arrange
      const { doc, editor } = startEditor('<p>one</p><p>two</p>');
      editor.enterEditing(doc.root.querySelectorAll('p')[1]);
      editor.extendPrevious();
      editor.extendPrevious();
      editor.extendPrevious();
      editor.extendPrevious();

      // act
      const r = deleteAndReplay(doc, editor);

      // assert
      expect(r.deleted).not.toContain('one');
      expect(r.deleted).not.toContain('two');
      expect(r.deleted).toContain('<p');
      expect(r.redone).toBe(r.deleted);
      expect(r.undoneAgain).toBe(r.undone);
      expect(r.undone).toContain('one');
      expect(r.undone).toContain('two');
      editor.destroy();
    });

    test('<p>one</p><p>two</p><p>three</p>: last two forward lands on one', () => {
      // arrange
      const { doc, editor } = startEditor('<p>one</p><p>two</p><p>three</p>');
      const [p1] = Array.from(doc.root.querySelectorAll('p'));
      editor.enterEditing(doc.root.querySelectorAll('p')[1]);
      editor.extendNext();
      editor.extendNext();

      // act
      const r = deleteAndReplay(doc, editor);

      // assert
      expect(r.deleted).toContain('one');
      expect(r.deleted).not.toContain('two');
      expect(r.deleted).not.toContain('three');
      expect(r.redone).toBe(r.deleted);
      expect(r.undoneAgain).toBe(r.undone);
      expect(r.undone).toContain('three');
      expect(p1.isConnected).toBe(true);
      editor.destroy();
    });

    test('<ul><li>one</li></ul>: all TOKENs keeps ancestors', () => {
      // arrange
      const { doc, editor } = startEditor('<ul><li>one</li></ul>');
      const li1 = doc.root.querySelector('li')!;
      editor.handleEnter();
      editor.extendPrevious();

      // act
      const r = deleteAndReplay(doc, editor);

      // assert
      expect(li1.isConnected).toBe(true);
      expect(r.deleted).not.toContain('one');
      expect(r.deleted).toContain('<li');
      expect(r.undone).toContain('one');
      expect(r.undoneAgain).toBe(r.undone);
      expect(r.redone).toBe(r.deleted);
      expect(alive(doc, editor)).toBe(true);
      editor.destroy();
    });

    test('<p>one</p><p>two</p>: selecting only one deletes its paragraph, two survives', () => {
      // arrange
      const { doc, editor } = startEditor('<p>one</p><p>two</p>');
      const [p1, p2] = Array.from(doc.root.querySelectorAll('p'));
      editor.enterEditing(p1);
      editor.extendNext();
      editor.extendPrevious();

      // act
      editor.getCursor()!.delete();

      // assert
      expect(editor.serialize()).not.toContain('one');
      expect(editor.serialize()).toContain('two');
      expect(p1.isConnected).toBe(false);
      expect(p2.isConnected).toBe(true);
      expect(alive(doc, editor)).toBe(true);

      // act
      editor.undo();

      // assert
      expect(editor.serialize()).toContain('one');
      expect(p1.isConnected).toBe(true);
      editor.destroy();
    });

    test('<ul><li>one</li></ul>: split before then insertTextBefore replays cleanly across undo/redo', () => {
      // arrange
      const { editor } = startEditor('<ul><li>one</li></ul>');
      editor.handleEnter();
      editor.getCursor()!.setInsertState('CURSOR_INSERT_BEFORE');
      editor.handleEnter();
      editor.getCursor()!.insertTextBefore('aa bb');

      // act
      while (editor.canUndo()) {
        editor.undo();
      }
      while (editor.canRedo()) {
        editor.redo();
      }

      // assert
      expect(editor.serialize()).toBe('<ul><li></li><li>aa bb one</li></ul>');
      editor.destroy();
    });

    test('<ul><li>one</li></ul>: split before with cursor marker in peer replays across undo/redo', () => {
      // arrange
      const { editor } = startEditor('<ul><li>one</li></ul>');
      editor.handleEnter();
      editor.getCursor()!.setInsertState('CURSOR_INSERT_BEFORE');
      editor.handleEnter();
      editor.getCursor()!.setInsertState('CURSOR_INSERT_BEFORE');

      // act
      editor.undo();
      editor.redo();

      // assert
      expect(editor.serialize()).toBe('<ul><li></li><li>one</li></ul>');
      editor.destroy();
    });
  });
});
