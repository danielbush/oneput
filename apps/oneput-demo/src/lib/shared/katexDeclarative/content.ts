import { currentValue, isPull, menuItem } from '@oneput/oneput';
import { OneputAction } from '@oneput/oneput/shared/actions/OneputAction.js';
import { readable } from '@oneput/oneput/shared/declarative/model/Readable.js';
import { rowBuilder } from '@oneput/oneput/shared/declarative/model/RowBuilder.js';
import { live, slot } from '@oneput/oneput/shared/declarative/model/Slot.js';
import type { ViewContext } from '@oneput/oneput/shared/declarative/model/ViewSources.js';
import { signalSource } from '@oneput/oneput/shared/declarative/signalSource.js';
import { dividerRow, standardRow } from '@oneput/oneput/shared/declarative/standardRow.js';
import { checkboxMenuItem } from '@oneput/oneput/shared/ui/menuItems/checkboxMenuItem.js';
import { infoMenuItem } from '@oneput/oneput/shared/ui/menuItems/infoMenuItem.js';
import { stdMenuItem } from '@oneput/oneput/shared/ui/menuItems/stdMenuItem.js';
import { sanitiseHtml, type SafeHtml } from '@oneput/safe-html';
import { Signal } from '@oneput/signals';
import type { KatexFormula } from './KatexFormula.js';

function helpText(error: string | null, submitKey: string | undefined) {
  if (error !== null) return `Invalid katex: ${error}`;
  return submitKey
    ? `Type some katex, then insert it with ${submitKey} or Send...`
    : 'Type some katex, then insert it with Send...';
}

/**
 * The view sources for the declarative KaTeX demo. The formula's signals go to
 * `live` row params, the input text and the status, so a change updates them
 * with no menu rebuild. The key sources read the active keys from the context,
 * so a rebind rebuilds the rows with the new hints.
 */
export function createContent(formula: KatexFormula) {
  const placeholder = sanitiseHtml('(preview)', 'ui').unwrapOr(null);
  const preview = new Signal.Computed(() => formula.preview.get() ?? placeholder);
  const insertDisabled = new Signal.Computed(() => !formula.canInsert.get());
  const status = new Signal.Computed(() =>
    formula.error.get() === null ? '' : '⚠️ Invalid katex'
  );
  return {
    slot: {
      source: readable(signalSource(formula.source)),
      displayMode: readable(signalSource(formula.displayMode)),
      error: readable(signalSource(formula.error)),
      preview: readable(signalSource(preview)),
      insertDisabled: readable(signalSource(insertDisabled)),
      status: readable(signalSource(status)),
      placeholder: (_: unknown, { bindingOf }: ViewContext) => {
        const key = bindingOf(OneputAction.SUBMIT);
        return key ? `Type some katex and hit ${key}...` : 'Type some katex...';
      },
      submitKey: (_: unknown, { bindingOf }: ViewContext) => bindingOf(OneputAction.SUBMIT),
      displayModeKey: (_: unknown, { bindingOf }: ViewContext) => bindingOf('TOGGLE_DISPLAY_MODE')
    },
    menuItem: {
      default: standardRow,
      divider: dividerRow,
      help: rowBuilder({
        params: { error: live<string | null>(), submitKey: slot<string | undefined>() },
        build: ({ id, params: { error, submitKey } }) =>
          infoMenuItem({
            id,
            icon: 'Info',
            msg: {
              get: () => helpText(currentValue(error), submitKey),
              subscribe: isPull(error) ? error.subscribe : undefined
            }
          })
      }),
      // One isolated formula, centered in both modes. A formula is larger than
      // the placeholder. See shared/katex/katex.css.
      preview: rowBuilder({
        params: { html: live<SafeHtml | null>() },
        build: ({ id, params: { html } }) =>
          menuItem({
            id,
            type: 'vflex',
            class: 'katex-preview-pane',
            style: { overflow: 'auto', display: 'block', textAlign: 'center' },
            children: [
              {
                id: `${id}-formula`,
                type: 'fchild',
                classes: ['katex-preview-formula'],
                style: { padding: '1rem', display: 'inline-block' },
                htmlContent: html
              }
            ]
          })
      }),
      // Disabled while there is nothing valid to insert.
      insert: rowBuilder({
        params: { disabled: live<boolean>(), hint: slot<string | undefined>() },
        build: ({ id, params: { disabled, hint } }, activate) =>
          stdMenuItem({
            id,
            textContent: 'Insert',
            left: (b) => [b.icon('ArrowUp')],
            bindingHint: hint,
            attr: { disabled },
            closeMenuOnAction: false,
            action: activate
          })
      }),
      displayMode: rowBuilder({
        params: { on: live<boolean>(), hint: slot<string | undefined>() },
        build: ({ id, params: { on, hint } }, activate) =>
          checkboxMenuItem({
            id,
            textContent: 'Display mode',
            ...(isPull(on) ? { source: on } : { checked: on }),
            bindingHint: hint,
            action: () => activate?.()
          })
      })
    }
  };
}

export type KatexContent = ReturnType<typeof createContent>;
