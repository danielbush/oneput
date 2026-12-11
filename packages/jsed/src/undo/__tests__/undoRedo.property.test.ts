// fast-check generates 25 random sequences of 1–5 insert, delete, undo, or redo actions.
// The model checks that undo and redo restore saved HTML, paragraph identity and order,
// and focus, including when replaying the full history in both directions.
// removeArtifacts strips internal anchors and unwraps implicit lines so the HTML
// comparison checks document content.
// On failure, fast-check shrinks the sequence by removing or simplifying actions
// until it finds a minimal sequence that still fails. Replay with the reported seed
// and path in fc.assert options, for example { numRuns: 25, seed: 123, path: '4:1' }.
// Each sequence creates and destroys an editor, so 25 runs leave headroom under the 1000 ms timeout.
import { Controller } from '@oneput/oneput';
import fc from 'fast-check';
import { expect, test } from 'vitest';
import { Editor } from '../../editor/Editor.js';
import { removeArtifacts } from '../../lib/ops/document.js';
import { makeRoot } from '../../test/util.js';

test('undo and redo restore document content and focus through mixed edits', () => {
  fc.assert(
    fc.property(
      fc.array(fc.constantFrom('insert before', 'insert after', 'delete', 'undo', 'redo'), {
        minLength: 1,
        maxLength: 5
      }),
      (actions) => {
        // arrange
        const doc = makeRoot('<p>One</p><p>Two</p>');
        const editor = Editor.createNull({
          document: doc,
          userInput: Controller.createNull().input
        });
        try {
          editor.start();
          const snapshot = () => {
            // Jsed keeps deletion markers in the live DOM for undo and redo.
            const content = doc.root.cloneNode(true) as HTMLElement;
            removeArtifacts(content);
            const focus = editor.nav.getFocus();
            expect(doc.root.contains(focus)).toBe(true);
            expect(focus?.isConnected).toBe(true);
            return {
              html: content.innerHTML,
              focus,
              paragraphs: [...doc.root.querySelectorAll('p')]
            };
          };
          const initial = snapshot();
          const history = [initial];
          let position = 0;
          const edits = {
            'insert before': () => editor.focusOps.insertNewBefore({ tagName: 'p' }),
            'insert after': () => editor.focusOps.insertNewAfter({ tagName: 'p' }),
            delete: () => editor.focusOps.delete()
          };

          const expectSnapshot = (actual: typeof initial, expected: typeof initial) => {
            expect(actual.html).toBe(expected.html);
            expect(actual.focus).toBe(expected.focus);
            expect(actual.paragraphs.length).toBe(expected.paragraphs.length);
            for (let i = 0; i < expected.paragraphs.length; i++) {
              expect(actual.paragraphs[i]).toBe(expected.paragraphs[i]);
            }
          };

          // act & assert
          for (const action of actions) {
            let edited = false;
            if (action === 'undo') {
              editor.undo();
              position = Math.max(0, position - 1);
            } else if (action === 'redo') {
              editor.redo();
              position = Math.min(history.length - 1, position + 1);
            } else {
              edited = edits[action]();
              // These edits are unavailable when all paragraphs are gone and focus is on the root.
              expect(edited).toBe(history[position].focus !== doc.root);
            }

            const actual = snapshot();
            if (edited) {
              expect(actual.html).not.toBe(history[position].html);
              history.splice(position + 1, history.length, actual);
              position++;
            } else {
              expectSnapshot(actual, history[position]);
            }
            expect(editor.canUndo()).toBe(position > 0);
            expect(editor.canRedo()).toBe(position < history.length - 1);
          }

          // act & assert
          // Step back through every saved state to the initial snapshot at position zero.
          while (position > 0) {
            editor.undo();
            position--;
            expectSnapshot(snapshot(), history[position]);
          }
          expect(editor.canUndo()).toBe(false);
          while (position < history.length - 1) {
            editor.redo();
            position++;
            expectSnapshot(snapshot(), history[position]);
          }
          expect(editor.canRedo()).toBe(false);
        } finally {
          editor.destroy();
        }
      }
    ),
    { numRuns: 25 }
  );
});
