import { errorMenuItem } from '../ui/menuItems/errorMenuItem.js';
import { rowBuilder, type RowParams } from './model/RowBuilder.js';
import { slot } from './model/Slot.js';

/**
 * The row builder that shows an error, with a button that copies it to the
 * system clipboard. The row raises no event, even when it has `send`.
 *
 * - `text`: the error message.
 * - `detail` (optional): more about the error, for example a stack trace.
 * - `icon` (optional): the icon at the left. With no icon, it is `CircleAlert`.
 * - `copyIcon` (optional): the icon on the copy button. With no icon, it is `Copy`.
 */
export const errorRow = rowBuilder({
  params: {
    text: slot<string>(),
    detail: slot<string | undefined>(),
    icon: slot<string | undefined>(),
    copyIcon: slot<string | undefined>()
  },
  build: ({ id, params: { text, detail, icon, copyIcon } }) =>
    errorMenuItem({
      id,
      msg: text,
      detail,
      icon: icon ?? 'CircleAlert',
      copyIcon: copyIcon ?? 'Copy'
    })
});

/** The params a view gives an {@link errorRow}. */
export type ErrorRowParams = RowParams<{ error: typeof errorRow }>['error'];
