import type { Controller, FlexParams } from '@oneput/oneput';
import {
  StandardLayout,
  type StandardLayoutIcons,
  type StandardLayoutParams
} from '@oneput/oneput/shared/ui/layout/StandardLayout.js';
import { icons } from './shared/icons.js';

/** StandardLayout slots (roles) mapped to this app's icons. */
const layoutIcons: StandardLayoutIcons = {
  Close: icons.X,
  Accept: icons.Check,
  Reject: icons.X,
  Send: icons.SendHorizontal,
  Back: icons.ArrowLeft,
  MenuToggle: icons.ChevronDown,
  Busy: icons.RotateCcw
};

export type LayoutSettings = StandardLayoutParams;

/** {@link StandardLayout} with an optional widget in the inner slot. */
class DemoLayout extends StandardLayout {
  constructor(
    ctl: Controller,
    params: LayoutSettings,
    private inner?: () => FlexParams
  ) {
    super(ctl, params, layoutIcons);
  }

  get innerUI() {
    return this.inner?.();
  }
}

/** Demo host layout. */
export const Layout = {
  create: (ctl: Controller, params: LayoutSettings = {}, inner?: () => FlexParams) =>
    new DemoLayout(ctl, params, inner)
};
