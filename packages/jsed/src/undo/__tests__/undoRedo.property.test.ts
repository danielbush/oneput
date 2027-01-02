import { Controller } from '@oneput/oneput';
import fc from 'fast-check';
import { afterAll, beforeAll, expect, test } from 'vitest';
import { Editor } from '../../editor/Editor.js';
import { EditorState } from '../../editor/lib/EditorState.js';
import { getNextLineSibling, getPreviousLineSibling } from '../../lib/core/line.js';
import {
  getNextElementSibling,
  getNextNodeSibling,
  getPreviousNodeSibling,
  getPreviousTokenSibling
} from '../../lib/core/sibling.js';
import {
  isAnchor,
  isIgnorable,
  isToken,
  JSED_OPAQUE_CLASS,
  JSED_SELECTION_CLASS
} from '../../lib/core/taxonomy.js';
import { removeArtifacts } from '../../lib/ops/document.js';
import { isEmpty } from '../../lib/ops/focusable/empty.js';
import { containsSelection } from '../../lib/ops/selection.js';
import { getSeparatorAfter, getSeparatorBefore } from '../../lib/ops/space.js';
import { getValue } from '../../lib/ops/token.js';
import { makeRoot } from '../../test/util.js';

const { FUZZ_RUNS, FUZZ_SEED } = process.env;
// The PR tier can exceed 100 ms because each run builds an editor and replays a whole edit history.
// It keeps the suite's 1000 ms timeout. Deep fuzzing relies on the CI job timeout.
const testOptions = FUZZ_RUNS === undefined ? undefined : { timeout: 0 };

function fuzzParameters<T>(examples: T[]): fc.Parameters<T> {
  // fast-check counts examples toward numRuns, so add them to keep the random run count.
  // Keep the PR tier deterministic and leave time for DOM setup and edits.
  if (FUZZ_RUNS === undefined) return { examples, numRuns: examples.length + 10, seed: 1 };

  const numRuns = Number(FUZZ_RUNS);
  if (!/^\d+$/.test(FUZZ_RUNS) || !Number.isSafeInteger(numRuns) || numRuns < 1) {
    throw new Error(`FUZZ_RUNS must be a positive integer, got ${JSON.stringify(FUZZ_RUNS)}`);
  }

  // Deep fuzzing uses a fresh seed unless FUZZ_SEED pins it for replay.
  if (FUZZ_SEED === undefined) return { examples, numRuns: examples.length + numRuns };

  const seed = Number(FUZZ_SEED);
  if (!/^-?\d+$/.test(FUZZ_SEED) || !Number.isSafeInteger(seed)) {
    throw new Error(`FUZZ_SEED must be an integer, got ${JSON.stringify(FUZZ_SEED)}`);
  }
  return { examples, numRuns: examples.length + numRuns, seed };
}

const textArb = fc.constantFrom('one', 'two', 'one two', 'three four five', 'foo.bar', 'a-b');
const inlineArb = fc.oneof(
  textArb,
  fc.constantFrom('<img alt="x">', '<br>', `<span class="${JSED_OPAQUE_CLASS}">badge</span>`),
  fc
    .tuple(fc.constantFrom('em', 'strong', 'code'), textArb)
    .map(([tag, text]) => `<${tag}>${text}</${tag}>`),
  textArb.map((text) => `<a href="#x">${text}</a>`)
);
const lineArb = fc.array(inlineArb, { maxLength: 2 }).map((parts) => parts.join(' '));
const blockArb = fc
  .tuple(fc.constantFrom('p', 'h2'), lineArb)
  .map(([tag, line]) => `<${tag}>${line}</${tag}>`);
const listArb = fc
  .array(lineArb, { minLength: 1, maxLength: 2 })
  .map((items) => `<ul>${items.map((line) => `<li>${line}</li>`).join('')}</ul>`);
const nestedListArb = fc
  .tuple(lineArb, lineArb, lineArb)
  .map(([a, b, c]) => `<ul><li>${a}<ul><li>${b}</li></ul></li><li>${c}</li></ul>`);
const blockquoteArb = fc
  .array(blockArb, { minLength: 1, maxLength: 2 })
  .map((blocks) => `<blockquote>${blocks.join('')}</blockquote>`);
const htmlDocArb = fc
  .array(fc.oneof(blockArb, listArb, nestedListArb, blockquoteArb), { minLength: 1, maxLength: 3 })
  .map((blocks) => blocks.join(''));

const actionsArb = fc.array(
  fc.constantFrom(
    'insertBefore',
    'insertAfter',
    'delete',
    'moveNext',
    'movePrevious',
    'moveUp',
    'moveDown',
    'enterEditing',
    'exitEditing',
    'typeLetter',
    'typePunctuation',
    'typeWords',
    'startInsertAfter',
    'startInsertBefore',
    'insertAfterLetter',
    'insertAfterWords',
    'insertBeforeLetter',
    'insertBeforeWords',
    'keepSpaceAfter',
    'keepSpaceBefore',
    'extendNext',
    'extendPrevious',
    'cancelSelection',
    'deleteSelection',
    'typeOverSelection',
    'wrapEm',
    'wrapStrong',
    'handleEnter',
    'handleDelete',
    'unwrap',
    'convert',
    'cut',
    'pasteBefore',
    'pasteAfter',
    'pasteAppend',
    'copyText',
    'cutText',
    'pasteTextBefore',
    'pasteTextAfter',
    'pasteTextOver',
    'moveElementAfterNext',
    'appendInside',
    'copyEmptyNext',
    'copyEmptyPrevious',
    'cleanup',
    'undo',
    'redo'
  ),
  { minLength: 1, maxLength: 15 }
);

interface Snapshot {
  html: string;
  focus: HTMLElement;
  elements: HTMLElement[];
}

// Focus contract per kind (undo and redo):
// - insert: explicit FOCUS on both.
// - paste: cut-paste undo moves the element back (repairFocus keeps connected focus); redo focuses it.
// - delete: undo always restores the prior focus; redo only repairs it when the removed node held focus.
// - keep: focus is left where it is (undo/redo only repair if detached, and focus is connected here).
// - keepSpace: undo and redo both place the cursor back on the token that held the kept space.
// - cursor / typing: depend on edit mode.
// `selectionFront`: in edit mode, undo re-seats the cursor on this TOKEN, not the selection head.
type Edit =
  | {
      kind: 'insert' | 'paste' | 'delete' | 'keep' | 'keepSpace' | 'cursor';
      selectionFront?: HTMLElement;
      /** The edit can replace content with identical content. */
      mayBeUnchanged?: boolean;
    }
  | {
      kind: 'typing';
      source: 'replace' | 'insert';
      rootToken?: HTMLElement;
      splitTokens: Set<HTMLElement>;
      wordCount: number;
    };

/** TOKENs a replacement created after `seat` that continue its word, so typing there continues the run. */
function getSplitTokens(seat: HTMLElement, lastToken: HTMLElement): Set<HTMLElement> {
  const splitTokens = new Set<HTMLElement>();
  let token: HTMLElement | null = lastToken;
  while (token && token !== seat) {
    if (!getSeparatorBefore(token)) splitTokens.add(token);
    token = getPreviousTokenSibling(token);
  }
  return splitTokens;
}

type HistoryEntry = Edit & { before: Snapshot; after: Snapshot };

let inlineStyle: HTMLStyleElement;
beforeAll(() => {
  // See INLINE_COMPUTED_STYLE for happy-dom's missing inline defaults.
  inlineStyle = document.createElement('style');
  inlineStyle.textContent = `a, em, strong, img, br, span.${JSED_OPAQUE_CLASS} { display: inline; }`;
  document.head.append(inlineStyle);
});
afterAll(() => inlineStyle.remove());

test('undo and redo restore document content and focus through mixed edits', testOptions, () => {
  let totalEdits = 0;
  fc.assert(
    fc.property(htmlDocArb, actionsArb, (html, actions) => {
      // arrange
      const doc = makeRoot(html);
      const editor = new Editor(
        EditorState.createNull({ document: doc, userInput: Controller.createNull().input })
      );

      try {
        editor.start();
        const snapshot = (): Snapshot => {
          const content = doc.root.cloneNode(true) as HTMLElement;
          removeArtifacts(content);
          // Moving focus can leave an empty class attribute. The generator authors no classes.
          for (const element of content.querySelectorAll('[class=""]')) {
            element.removeAttribute('class');
          }
          const focus = editor.nav.getFocus();
          if (!focus || !doc.root.contains(focus) || !focus.isConnected) {
            throw new Error('Editor focus is detached from the document root');
          }
          return {
            html: content.innerHTML,
            focus,
            elements: [...doc.root.querySelectorAll<HTMLElement>('*')].filter(
              (el) =>
                !isIgnorable(el) && !isToken(el) && !el.classList.contains(JSED_SELECTION_CLASS)
            )
          };
        };

        const expectContent = (actual: Snapshot, expected: Snapshot, operation: string) => {
          expect(actual.html, operation).toBe(expected.html);
          expect(actual.elements, operation).toHaveLength(expected.elements.length);
          for (const [index, element] of expected.elements.entries()) {
            expect(actual.elements[index], operation).toBe(element);
          }
        };

        const history: HistoryEntry[] = [];
        let position = 0;
        const expectAvailability = () => {
          expect(editor.canUndo()).toBe(position > 0);
          expect(editor.canRedo()).toBe(position < history.length);
        };

        const replay = (direction: 'undo' | 'redo', before: Snapshot) => {
          const entry = history[direction === 'undo' ? position - 1 : position];
          const editing = editor.isEditing();
          // Redo of a view-mode delete only repairs focus if it removes the current focus.
          const repairsFocus = entry?.before.focus.contains(before.focus);
          // FOCUS records leave edit mode, then follow the view-mode contract.
          const cursorEntry =
            entry?.kind === 'cursor' || entry?.kind === 'typing' || entry?.kind === 'keepSpace';
          editor[direction]();
          if (entry) expect(editor.isEditing(), direction).toBe(editing && cursorEntry);
          const actual = snapshot();
          if (!entry) {
            expectContent(actual, before, direction);
            expect(actual.focus, direction).toBe(before.focus);
          } else {
            position += direction === 'undo' ? -1 : 1;
            const expected = direction === 'undo' ? entry.before : entry.after;
            expectContent(actual, expected, direction);
            const detachedByCursorReplay =
              entry.kind === 'cursor' && !editing && !doc.root.contains(before.focus);
            const restoresFocus =
              entry.kind === 'cursor' || entry.kind === 'typing' || entry.kind === 'keepSpace'
                ? editing
                : entry.kind === 'keep'
                  ? false
                  : entry.kind === 'paste'
                    ? direction === 'redo'
                    : entry.kind === 'insert' || direction === 'undo' || repairsFocus;
            if (entry.kind === 'keepSpace') {
              // KeepInsertSpace places the cursor back on the token that owned the space on both undo and redo.
              expect(actual.focus, direction).toBe(
                restoresFocus ? entry.before.focus : before.focus
              );
            } else if (
              editing &&
              entry.kind !== 'typing' &&
              entry.selectionFront &&
              direction === 'undo'
            ) {
              const place = editor.getCursor()!.getPlace();
              expect(place, direction).toBe(entry.selectionFront);
              expect(actual.focus.contains(place), direction).toBe(true);
            } else if (detachedByCursorReplay) {
              expect(actual.focus, direction).not.toBe(before.focus);
            } else {
              expect(actual.focus, direction).toBe(restoresFocus ? expected.focus : before.focus);
            }
          }
          expectAvailability();
          return actual;
        };

        const typeInput = (
          beforeValue: string,
          value: string,
          beforeCaret = beforeValue.length,
          caret = value.length
        ) =>
          editor.state.ops.processUserInput({
            value,
            beforeValue,
            range: [caret, caret],
            beforeRange: [beforeCaret, beforeCaret],
            cause: 'user'
          });

        const initial = snapshot();
        let current = initial;
        expectAvailability();

        // act & assert
        for (const action of actions) {
          if (action === 'undo' || action === 'redo') {
            current = replay(action, current);
            continue;
          }

          const cursor = editor.getCursor();
          const seat = cursor?.getPlace();
          const typingSeat = isToken(seat) && !cursor?.getSelection() ? seat : undefined;
          const insertSeat = typingSeat && !isAnchor(typingSeat) ? typingSeat : undefined;
          let edit: Edit | undefined;
          switch (action) {
            case 'insertBefore':
              if (editor.focusOps.insertNewBefore({ tagName: 'p' })) edit = { kind: 'insert' };
              break;
            case 'insertAfter':
              if (editor.focusOps.insertNewAfter({ tagName: 'p' })) edit = { kind: 'insert' };
              break;
            case 'delete':
              if (editor.focusOps.delete()) edit = { kind: 'delete' };
              break;
            case 'moveNext':
              if (
                cursor &&
                seat &&
                cursor.isInsertingAfter() &&
                !getSeparatorAfter(seat) &&
                !!getNextNodeSibling(seat)
              ) {
                edit = { kind: 'keepSpace' };
              }
              editor.moveNext();
              break;
            case 'movePrevious':
              if (
                cursor &&
                seat &&
                cursor.isInsertingBefore() &&
                !getSeparatorBefore(seat) &&
                !!getPreviousNodeSibling(seat)
              ) {
                edit = { kind: 'keepSpace' };
              }
              editor.movePrevious();
              break;
            case 'moveUp':
            case 'moveDown':
              editor[action]();
              break;
            case 'enterEditing':
              if (!cursor) editor.enterEditing();
              break;
            case 'exitEditing':
              if (cursor) editor.exitEditing();
              break;
            case 'typeLetter':
            case 'typePunctuation':
            case 'typeWords':
              if (cursor && typingSeat) {
                const typed = { typeLetter: 'x', typePunctuation: '.', typeWords: 'x yy' }[action];
                const value = getValue(typingSeat);
                typeInput(value, value + typed);
                edit = {
                  kind: 'typing',
                  source: 'replace',
                  rootToken: typingSeat,
                  splitTokens: getSplitTokens(typingSeat, cursor.getPlace()),
                  wordCount: action === 'typeWords' ? 2 : 1
                };
              }
              break;
            case 'startInsertAfter':
              if (insertSeat) {
                const value = getValue(insertSeat);
                typeInput(value, `${value} `);
              }
              break;
            case 'startInsertBefore':
              if (insertSeat) {
                const value = getValue(insertSeat);
                typeInput(value, ` ${value}`, 0, 1);
              }
              break;
            case 'insertAfterLetter':
            case 'insertAfterWords':
            case 'insertBeforeLetter':
            case 'insertBeforeWords':
              if (cursor && insertSeat) {
                const value = getValue(insertSeat);
                const isLetter = action === 'insertAfterLetter' || action === 'insertBeforeLetter';
                const inserted = isLetter ? 'a' : 'aa bb';
                if (action === 'insertAfterLetter' || action === 'insertAfterWords') {
                  typeInput(`${value} `, `${value} ${inserted}`);
                } else {
                  typeInput(` ${value}`, `${inserted} ${value}`, 0, inserted.length);
                }
                edit = {
                  kind: 'typing',
                  source: 'insert',
                  splitTokens: new Set([cursor.getPlace()]),
                  wordCount: isLetter ? 1 : 2
                };
              }
              break;
            case 'keepSpaceAfter':
              if (insertSeat) {
                const value = getValue(insertSeat);
                typeInput(value, `${value} `);
                if (!getSeparatorAfter(insertSeat) && !!getNextNodeSibling(insertSeat)) {
                  edit = { kind: 'keepSpace' };
                }
                typeInput(`${value} `, `${value}  `);
              }
              break;
            case 'keepSpaceBefore':
              if (insertSeat) {
                const value = getValue(insertSeat);
                typeInput(value, ` ${value}`, 0, 1);
                if (!getSeparatorBefore(insertSeat) && !!getPreviousNodeSibling(insertSeat)) {
                  edit = { kind: 'keepSpace' };
                }
                editor.movePrevious();
              }
              break;
            case 'extendNext':
            case 'extendPrevious':
            case 'cancelSelection':
              editor[action === 'cancelSelection' ? 'handleExit' : action]();
              break;
            case 'deleteSelection':
              if (cursor?.getSelection() && cursor.delete()) edit = { kind: 'cursor' };
              break;
            case 'typeOverSelection':
              {
                const selectionFront = cursor?.getSelection()?.getFront();
                if (selectionFront && cursor?.replaceWithText('aa bb')) {
                  edit = { kind: 'cursor', selectionFront };
                }
              }
              break;
            case 'wrapEm':
            case 'wrapStrong':
              {
                const selectionFront = cursor?.getSelection()?.getFront();
                if (cursor && cursor.wrap(action === 'wrapEm' ? 'em' : 'strong')) {
                  edit = { kind: 'cursor', selectionFront };
                }
              }
              break;
            case 'handleEnter':
              if (isToken(seat)) edit = { kind: 'cursor' };
              editor.handleEnter();
              break;
            case 'handleDelete':
              if (cursor?.getSelection()) {
                // With a selection, seat.parentElement is the .jsed-selection wrapper, so the
                // empty-line oracle below does not apply. Observe whether the delete changed content.
                const beforeHtml = snapshot().html;
                editor.handleDelete();
                if (snapshot().html !== beforeHtml) edit = { kind: 'cursor' };
                break;
              }
              if (
                seat?.parentElement &&
                isAnchor(seat) &&
                isEmpty(seat.parentElement) &&
                (getPreviousLineSibling(seat, doc.root) || getNextLineSibling(seat, doc.root))
              ) {
                edit = { kind: 'cursor' };
              }
              editor.handleDelete();
              break;
            case 'unwrap':
              // Explicit FOCUS on undo (wrapper) and redo (unwrapped child).
              if (!cursor) {
                const voids = [...doc.root.querySelectorAll('img, br')];
                if (editor.focusOps.unwrap()) edit = { kind: 'insert' };
                // Unwrap must never delete a void element.
                expect([...doc.root.querySelectorAll('img, br')], action).toEqual(voids);
              }
              break;
            case 'convert':
              if (!cursor) {
                const focusTag = editor.nav.getFocus()?.localName;
                const tagName = editor.focusOps
                  .getConversionCandidates()
                  .find((candidate) => candidate !== focusTag);
                // Explicit FOCUS on undo (original) and redo (converted).
                if (tagName && editor.focusOps.convert(tagName)) edit = { kind: 'insert' };
              }
              break;
            case 'cut':
              if (!cursor) editor.focusOps.cut();
              break;
            case 'pasteBefore':
            case 'pasteAfter':
            case 'pasteAppend':
              // Cut-paste undo moves the element back (repairFocus keeps connected focus); redo focuses it.
              if (!cursor && editor.focusOps[action]()) edit = { kind: 'paste' };
              break;
            case 'copyText':
              editor.cursorOps.copy();
              break;
            case 'cutText':
              if (editor.cursorOps.cut()) edit = { kind: 'cursor' };
              break;
            case 'pasteTextBefore':
              if (editor.cursorOps.pasteBefore()) edit = { kind: 'cursor' };
              break;
            case 'pasteTextAfter':
              if (editor.cursorOps.pasteAfter()) edit = { kind: 'cursor' };
              break;
            case 'pasteTextOver':
              {
                const selectionFront = cursor?.getSelection()?.getFront();
                if (editor.cursorOps.pasteOver()) {
                  edit = { kind: 'cursor', selectionFront, mayBeUnchanged: true };
                }
              }
              break;
            case 'moveElementAfterNext':
              {
                const focus = editor.nav.getFocus();
                const next = focus ? getNextElementSibling(focus) : null;
                if (
                  !cursor &&
                  focus &&
                  next &&
                  editor.focusOps.moveElement(focus, { type: 'after', ref: next })
                ) {
                  // Undo repairs focus only if it was detached; otherwise focus stays put.
                  edit = { kind: 'keep' };
                }
              }
              break;
            case 'appendInside':
              if (!cursor && editor.focusOps.appendNew({ tagName: 'p' })) edit = { kind: 'insert' };
              break;
            case 'copyEmptyNext':
            case 'copyEmptyPrevious':
              if (editor.focusOps[action]()) edit = { kind: 'insert' };
              break;
            case 'cleanup':
              {
                // Background cleanup at its most eager: only the CURSOR and SELECTION keep a LINE.
                const { tokenizer } = editor.state;
                const isKept = (line: HTMLElement) =>
                  tokenizer.lineContainsCursor(line) || containsSelection(line);
                while (tokenizer.getDetokenizer().cleanupOne(isKept));
              }
              break;
            default:
              action satisfies 'undo' | 'redo';
          }

          const after = snapshot();
          // HTML forbids a link inside a link.
          expect(doc.root.querySelectorAll('a a'), action).toHaveLength(0);
          if (edit) {
            // A move can swap identical elements, and removeArtifacts strips empty IMPLICIT_LINEs,
            // so compare element identity and order to see those live changes.
            const changed =
              after.html !== current.html ||
              after.elements.length !== current.elements.length ||
              after.elements.some((element, index) => element !== current.elements[index]);
            if (edit.kind === 'typing' || !edit.mayBeUnchanged) {
              expect(changed, action).toBe(true);
            }
            totalEdits++;
            const previous = history[position - 1];
            history.splice(position);
            const mergesWithPrevious =
              edit.kind === 'typing' &&
              edit.source === 'replace' &&
              previous?.kind === 'typing' &&
              ((previous.source === 'replace' &&
                (previous.rootToken === edit.rootToken ||
                  (edit.rootToken !== undefined && previous.splitTokens.has(edit.rootToken)))) ||
                (previous.source === 'insert' &&
                  previous.wordCount === 1 &&
                  edit.rootToken !== undefined &&
                  previous.splitTokens.has(edit.rootToken)));
            if (mergesWithPrevious && edit.kind === 'typing' && previous?.kind === 'typing') {
              previous.after = after;
              for (const tok of edit.splitTokens) previous.splitTokens.add(tok);
              if (edit.wordCount > 1) previous.wordCount += edit.wordCount - 1;
            } else {
              history.push({ ...edit, before: current, after });
              position++;
            }
          } else {
            expectContent(after, current, action);
          }
          expectAvailability();
          current = after;
        }

        while (position > 0) current = replay('undo', current);
        expectContent(current, initial, 'full undo');
        while (position < history.length) current = replay('redo', current);
      } finally {
        editor.destroy();
      }
    }),
    fuzzParameters([
      // Redo of a cut puts its ANCHOR back ahead of the tombstones later typing left.
      ['<p>one</p>', ['enterEditing', 'cutText', 'typeWords', 'insertBefore']],
      // Undoing a move removes the ANCHOR under the CURSOR.
      [
        '<ul><li><ul><li>one <code>one</code></li></ul></li><li></li></ul>',
        ['handleEnter', 'wrapEm', 'moveUp', 'moveElementAfterNext', 'enterEditing']
      ],
      // Undoing a type-over seats the CURSOR on the SELECTION front, not its head.
      [
        '<blockquote><p><em>one</em></p></blockquote>',
        ['enterEditing', 'extendNext', 'typeOverSelection']
      ],
      // Undoing a FOCUS op while editing leaves edit mode (seed 21).
      [
        '<p><em>one</em> <code>one</code></p>',
        ['delete', 'enterEditing', 'undo', 'insertAfterLetter']
      ],
      // moveElement refuses an IMPLICIT_LINE, so moving the empty one is a no-op (seed 22).
      ['<ul><li></li></ul>', ['appendInside', 'moveUp', 'moveElementAfterNext', 'insertBefore']],
      // Unwrap with FOCUS on a void element.
      ['<p><img alt="x"></p>', ['moveDown', 'moveNext', 'unwrap']],
      ['<p><br></p>', ['moveDown', 'moveNext', 'unwrap']],
      // A link pasted into a link is unwrapped.
      [
        '<p><a href="#x">one two</a></p>',
        ['enterEditing', 'copyText', 'pasteTextAfter', 'cleanup', 'undo', 'cleanup', 'redo']
      ],
      // Pasting a TOKEN over itself records an edit without changing the content.
      ['<p>one two</p>', ['enterEditing', 'copyText', 'pasteTextOver', 'undo', 'redo']],
      // Paste over a SELECTION that leaves an element.
      [
        '<p><em>one two</em> three</p>',
        [
          'enterEditing',
          // The CURSOR starts on the ANCHOR before <em>.
          'moveNext',
          'copyText',
          'moveNext',
          'extendNext',
          'pasteTextOver',
          'cleanup',
          'undo',
          'redo'
        ]
      ]
    ])
  );
  expect(totalEdits).toBeGreaterThan(0);
});

test.each([
  ['TOKEN', '<p>one two</p>', ['copy', 'moveNext'], '<p>one one</p>'],
  [
    'SELECTION that leaves an element',
    '<p><em>one two</em> three</p>',
    ['moveNext', 'copy', 'moveNext', 'extendNext'],
    '<p><em>one one</em></p>'
  ]
] as const)('paste over changes the document: %s', (_, html, steps, expected) => {
  // arrange: copy `one`, then move to what it replaces
  const doc = makeRoot(html);
  const editor = Editor.createNull({ document: doc, userInput: Controller.createNull().input });
  editor.start();
  editor.handleEnter();
  for (const step of steps) {
    if (step === 'copy') editor.cursorOps.copy();
    else editor[step]();
  }
  const content = () =>
    editor
      .serializeElement(doc.root)
      ._unsafeUnwrap()
      .replace(/ class=""/g, '');
  const before = content();

  // act
  const pasted = editor.cursorOps.pasteOver();

  // assert
  expect(pasted).toBe(true);
  expect(content()).toContain(expected);
  expect(content()).not.toBe(before);
  editor.destroy();
});

test.each([
  [
    'TOKEN',
    '<p>one two three</p>',
    ['moveNext'],
    'moveNext',
    '<p>one three</p>',
    '<p>one three two</p>'
  ],
  [
    'SELECTION',
    '<p>one <em>two three</em> four</p>',
    ['moveNext', 'extendNext'],
    'moveNext',
    '<p>one  four</p>',
    '<p>one  four <em>two three</em></p>'
  ],
  [
    'all cut content restored',
    '<p>one two<img alt="x"></p>',
    ['moveNext', 'extendNext'],
    undefined,
    '<p>one</p>',
    '<p>one two<img alt="x"></p>'
  ]
] as const)('cut and paste replay: %s', (_, html, steps, move, afterCut, afterPaste) => {
  // arrange
  const doc = makeRoot(html);
  const editor = Editor.createNull({ document: doc, userInput: Controller.createNull().input });
  editor.start();
  editor.handleEnter();
  for (const step of steps) editor[step]();
  const content = () =>
    editor
      .serializeElement(doc.root)
      ._unsafeUnwrap()
      .replace(/ class=""/g, '');
  const initial = content();

  // act
  const cut = editor.cursorOps.cut();
  const cutContent = content();
  editor.undo();
  const cutUndone = content();
  editor.redo();
  if (move) editor[move]();
  const pasted = editor.cursorOps.paste();
  const pastedContent = content();
  editor.undo();
  editor.undo();
  const allUndone = content();
  editor.redo();
  editor.redo();

  // assert
  expect([cut, pasted]).toEqual([true, true]);
  expect(cutContent).toBe(afterCut);
  expect(cutUndone).toBe(initial);
  expect(pastedContent).toBe(afterPaste);
  expect(allUndone).toBe(initial);
  expect(content()).toBe(pastedContent);
  editor.destroy();
});
