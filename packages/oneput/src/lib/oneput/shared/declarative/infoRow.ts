import { infoMenuItem } from '../ui/menuItems/infoMenuItem.js';
import { rowBuilder, type RowParams } from './model/RowBuilder.js';
import { slot } from './model/Slot.js';

/**
 * The row builder that shows an information message. It raises no event,
 * even when the row has `send`.
 *
 * - `text`: the message.
 * - `detail` (optional): text below the message.
 * - `icon` (optional): the icon at the left. With no icon, it is `Info`.
 */
export const infoRow = rowBuilder({
  params: {
    text: slot<string>(),
    detail: slot<string | undefined>(),
    icon: slot<string | undefined>()
  },
  build: ({ id, params: { text, detail, icon } }) =>
    infoMenuItem({ id, msg: text, detail, icon: icon ?? 'Info' })
});

/** The params a view gives an {@link infoRow}. */
export type InfoRowParams = RowParams<{ info: typeof infoRow }>['info'];
