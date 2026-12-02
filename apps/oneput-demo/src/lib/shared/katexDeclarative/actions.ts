import type { ViewFor } from '@oneput/oneput/shared/declarative/model/ViewDef.js';
import type { OneputEvent } from '@oneput/oneput/shared/declarative/oneputEvents.js';
import { setup } from 'xstate';
import { viewLayouts } from '../../common/layout.js';
import type { DemoDocument } from '../katex/katex.js';
import type { KatexContent } from './content.js';
import type { KatexFormula } from './KatexFormula.js';

/** The events that the rows, the actions and the Send button send. */
export type KatexEvent = { type: 'INSERT' } | { type: 'TOGGLE_DISPLAY_MODE' };
type KatexView = ViewFor<KatexContent, typeof viewLayouts, KatexEvent>;

/**
 * The preview row in the machine's view. It stands for the input (INPUT_ROW):
 * it has no action, thus while it has menu focus, Enter writes a newline in
 * the textarea.
 */
const previewRowId = 'katex-preview';

/**
 * Link the named operations to the formula, and to the page that accepted
 * formulas go in. Both stay out of the machine's context.
 */
export function createActions(doc: DemoDocument, formula: KatexFormula) {
  return setup({
    types: {
      events: {} as OneputEvent | KatexEvent,
      meta: {} as { view?: KatexView }
    },
    guards: {
      canInsert: () => formula.canInsert.get(),
      // Keyboard focus only: pointer hover and Oneput's own focus moves must
      // not take the input away while the user types.
      keyboardOnPreview: ({ event }) =>
        event.type === 'ITEM_FOCUSED' && event.cause === 'keyboard' && event.id === previewRowId,
      keyboardOnOtherRow: ({ event }) =>
        event.type === 'ITEM_FOCUSED' && event.cause === 'keyboard' && event.id !== previewRowId,
      inputFocused: ({ event }) => event.type === 'INPUT_FOCUS_CHANGED' && event.focused
    },
    actions: {
      resetFormula: () => formula.reset(),
      writeSource: (_, params: { value: string }) => formula.setSource(params.value),
      toggleDisplayMode: () => formula.toggleDisplayMode(),
      // The `canInsert` guard runs first; the check narrows the type.
      insert: () => {
        const compiled = formula.compiled.get();
        if ('html' in compiled) doc.append(compiled.html, formula.displayMode.get());
      },
      clearSource: () => formula.setSource('')
    }
  });
}
