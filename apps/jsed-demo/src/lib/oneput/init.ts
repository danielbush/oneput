import type { Controller } from '@oneput/oneput';
import { Root } from './apps/root/Root.js';
import { WordFilter } from '@oneput/oneput/shared/filters/WordFilter.js';
import { DynamicPlaceholder } from '@oneput/oneput/shared/ui/DynamicPlaceholder.js';

export function init(ctl: Controller): void {
  const dynamicPlaceholder = DynamicPlaceholder.create(ctl, (params) =>
    params.menuOpenBinding
      ? params.isMenuOpen
        ? `Close menu with ${params.menuOpenBinding}...`
        : `Open menu with ${params.menuOpenBinding}...`
      : 'Type here...'
  );

  ctl.menu.setDefaultFilter(WordFilter.create().filter);
  ctl.menu.setDefaultFocusBehaviour('last-action,first');
  ctl.input.setDefaultPlaceholder(dynamicPlaceholder);

  ctl.app.run(Root.create(ctl));
}
