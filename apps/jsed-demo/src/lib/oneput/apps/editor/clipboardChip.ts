import type { FlexParams } from '@oneput/oneput';
import { icons } from '../../shared/icons.js';

/** Shows what is waiting to be pasted, and the key that cancels it. */
export const clipboardChip = (preview: string): FlexParams => ({
  id: 'clipboard-chip',
  type: 'hflex',
  classes: ['clipboard-chip'],
  attr: { role: 'status' },
  children: [
    {
      id: 'clipboard-chip-icon',
      type: 'fchild',
      classes: ['clipboard-chip__icon'],
      icon: icons.Copy
    },
    {
      id: 'clipboard-chip-text',
      type: 'fchild',
      classes: ['clipboard-chip__text'],
      textContent: preview
    },
    {
      id: 'clipboard-chip-hint',
      type: 'fchild',
      tag: 'kbd',
      classes: ['clipboard-chip__hint'],
      textContent: 'Esc'
    }
  ]
});
