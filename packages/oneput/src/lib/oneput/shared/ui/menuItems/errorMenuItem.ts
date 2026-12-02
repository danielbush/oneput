import { cell, currentValue, type MaybePull, type Pull } from '../../../lib/pull.js';
import type { MenuItem } from '../../../types.js';
import { Clipboard } from '../../lib/Clipboard.js';
import { stdMenuItem } from './stdMenuItem.js';

/** The time in ms that the copy status shows before it clears. */
const COPY_STATUS_MS = 1500;

const COPY_STATUS_TEXT = { idle: '', copied: 'Copied', failed: 'Copy failed' } as const;

export type ErrorMenuItemParams = {
  id: string;
  /** The error message. It wraps; it is not cut to one line. */
  msg: MaybePull<string>;
  /** More about the error, for example a stack trace. It keeps line breaks. */
  detail?: MaybePull<string>;
  /** The icon at the left. */
  icon: string;
  /** The icon on the copy button. */
  copyIcon: string;
  /** The clipboard that the copy button writes to. Defaults to the system clipboard. */
  clipboard?: Clipboard;
};

/**
 * A menu row that shows an error, with a button that copies it. Menu focus
 * skips the row; the copy button gets focus with Tab.
 *
 * The copy button writes `msg`, then a blank line and `detail` if there is
 * detail. It reads them when you click, so a {@link Pull} gives the live value.
 * The ID of the button is `{id}-copy`. Next to it, `{id}-copy-status` shows
 * "Copied" or "Copy failed" for a short time.
 */
export function errorMenuItem({
  id,
  msg,
  detail,
  icon,
  copyIcon,
  clipboard = Clipboard.create()
}: ErrorMenuItemParams): MenuItem {
  const status = cell<keyof typeof COPY_STATUS_TEXT>('idle');
  const statusText: Pull<string> = {
    get: () => COPY_STATUS_TEXT[status.get()],
    subscribe: status.subscribe
  };
  let clearStatus: ReturnType<typeof setTimeout> | undefined;
  let generation = 0;
  const showStatus = (next: 'copied' | 'failed') => {
    clearTimeout(clearStatus);
    status.set(next);
    clearStatus = setTimeout(() => status.set('idle'), COPY_STATUS_MS);
  };
  const copy = () => {
    const text =
      detail === undefined ? currentValue(msg) : `${currentValue(msg)}\n\n${currentValue(detail)}`;
    const mine = ++generation;
    clearTimeout(clearStatus);
    void clipboard.writeText(text).match(
      () => mine === generation && showStatus('copied'),
      () => mine === generation && showStatus('failed')
    );
  };

  return {
    ...stdMenuItem({
      id,
      classes: ['oneput__menu-item', 'oneput__error-menu-item'],
      left: (b) => [b.icon(icon)],
      textContent: msg,
      right: (b) => [
        b.fchild({
          id: `${id}-copy-status`,
          classes: ['oneput__error-menu-item-copy-status'],
          attr: { role: 'status' },
          textContent: statusText
        }),
        b.iconButton(copyIcon, {
          id: `${id}-copy`,
          title: 'Copy error',
          attr: { 'aria-label': 'Copy error' },
          onClick: copy
        })
      ],
      bottom:
        detail === undefined
          ? undefined
          : { textContent: detail, attr: { tabindex: '0', 'aria-label': 'Error details' } }
    }),
    ignored: true
  };
}
