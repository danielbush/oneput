import type { InputIntent } from '../../input/decideInputIntent.js';
import type { Cursor } from '../../cursor/Cursor.js';
import type { EditorState } from './EditorState.js';

/**
 * Carry out a decided InputIntent on the CURSOR and emit the resulting text change.
 */
export function applyInputIntent(
  state: EditorState,
  cursor: Cursor,
  currentTokenValue: string,
  intent: InputIntent
): void {
  switch (intent.type) {
    case 'start-append-current':
      void state.userInput.setInputValue(currentTokenValue);
      state.userInput.moveCursorToEnd();
      cursor.setStateFromSelection('CURSOR_AT_END');
      cursor.setStateFromInput(currentTokenValue);
      return;

    case 'move-next-on-space':
      cursor.moveNext();
      return;

    case 'delete-current': {
      cursor.delete({ type: intent.deletionType });
      state.eventsEmitter.emitTextChange({
        type: 'token-text-change',
        token: cursor.getPlace()
      });
      cursor.setStateFromInput(intent.inputValue);
      return;
    }

    case 'start-insert-after-current': {
      cursor.setStateFromSelection('CURSOR_AT_END');
      // No SEPARATOR yet: the insert makes it with the first character, so
      // a cancelled insert changes nothing. The marker draws the gap.
      cursor.setStateFromInput(intent.inputValue);
      return;
    }

    case 'insert-after-current': {
      const lastToken = cursor.insertTextAfter(intent.insertedText, {
        inputCursorPosition: 'end'
      });
      cursor.setStateFromInput(intent.inputValue);
      if (lastToken) {
        state.eventsEmitter.emitTextChange({
          type: 'token-text-change',
          token: cursor.getPlace()
        });
      }
      return;
    }

    case 'start-insert-before-current': {
      state.userInput.moveCursorToBeginning();
      cursor.setStateFromSelection('CURSOR_AT_BEGINNING');
      // See start-insert-after-current.
      cursor.setStateFromInput(intent.inputValue);
      return;
    }

    case 'insert-before-current': {
      const lastToken = cursor.insertTextBefore(intent.insertedText, {
        inputCursorPosition: 'end'
      });
      cursor.setStateFromInput(intent.inputValue);
      if (lastToken) {
        state.eventsEmitter.emitTextChange({
          type: 'token-text-change',
          token: cursor.getPlace()
        });
      }
      return;
    }

    case 'rewrite-current': {
      const result = cursor.replaceWithText(intent.inputValue, {
        inputCursorPosition: intent.userTypedInteriorSpace ? 'beginning' : 'noChange'
      });
      cursor.setStateFromInput(intent.inputValue);
      if (result) {
        state.eventsEmitter.emitTextChange({
          type: 'token-text-change',
          token: cursor.getPlace()
        });
      }
      return;
    }
  }
}
