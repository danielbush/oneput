import { Controller } from '@oneput/oneput';
import fc from 'fast-check';
import { expect, test } from 'vitest';
import { Editor } from '../../editor/Editor.js';
import { removeArtifacts } from '../../lib/ops/document.js';
import { makeRoot } from '../../test/util.js';

const { FUZZ_RUNS, FUZZ_SEED } = process.env;
// The PR tier uses the suite's 1000 ms timeout. Deep fuzzing relies on the CI job timeout.
const testOptions = FUZZ_RUNS === undefined ? undefined : { timeout: 0 };

function fuzzParameters(): fc.Parameters<unknown> {
  // Keep the PR tier deterministic and leave time for DOM setup and edits.
  if (FUZZ_RUNS === undefined) return { numRuns: 10, seed: 1 };

  const numRuns = Number(FUZZ_RUNS);
  if (!/^\d+$/.test(FUZZ_RUNS) || !Number.isSafeInteger(numRuns) || numRuns < 1) {
    throw new Error(`FUZZ_RUNS must be a positive integer, got ${JSON.stringify(FUZZ_RUNS)}`);
  }

  // Deep fuzzing uses a fresh seed unless FUZZ_SEED pins it for replay.
  if (FUZZ_SEED === undefined) return { numRuns };

  const seed = Number(FUZZ_SEED);
  if (!/^-?\d+$/.test(FUZZ_SEED) || !Number.isSafeInteger(seed)) {
    throw new Error(`FUZZ_SEED must be an integer, got ${JSON.stringify(FUZZ_SEED)}`);
  }
  return { numRuns, seed };
}

test('undo and redo restore document content and focus through mixed edits', testOptions, () => {
  const parameters = fuzzParameters();
  // On failure, fast-check shrinks the input by trying shorter or simpler sequences that still fail.
  // Each real edit saves a snapshot to history; each undo, redo, or rejected edit asserts state matches it.
  fc.assert(
    fc.property(
      // Generate random sequences of 1–5 insert, delete, undo, or redo actions.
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
            // Strip internal anchors and unwrap implicit lines so the HTML comparison checks content.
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
            // The test records each forward edit's actual snapshot in history without predicting it,
            // then checks that undo and redo reproduce those exact snapshots.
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
    parameters
  );
});
