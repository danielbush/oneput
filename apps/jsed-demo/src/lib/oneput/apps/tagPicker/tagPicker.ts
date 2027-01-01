import type { AppObject, Controller } from '@oneput/oneput';
import { stdMenuItem } from '@oneput/oneput/shared/ui/menuItems/stdMenuItem.js';
import type { LayoutSettings } from '../../layout.js';
import { icons } from '../../shared/icons.js';

export type TagChoice = {
  id: string;
  label: string;
  /** Returns false when the editor refused the change. */
  apply: () => boolean;
};

/** A menu for choosing one tag; it exits after the choice or when the menu closes. */
export class TagPicker implements AppObject {
  static create(
    ctl: Controller,
    params: { title: string; choices: TagChoice[]; canApply: () => boolean }
  ) {
    return new TagPicker(ctl, params.title, params.choices, params.canApply);
  }

  constructor(
    private ctl: Controller,
    private title: string,
    private choices: TagChoice[],
    /** False once the target the picker was opened for can no longer be changed. */
    private canApply: () => boolean
  ) {}

  onStart = () => {
    this.ctl.ui.update<LayoutSettings>({ params: { menuTitle: this.title } });
    this.ctl.input.setPlaceholder('Type to filter tags...');
    this.ctl.input.focus();
  };

  onMenuOpenChange = ({ open }: { open: boolean }) => {
    if (!open) this.ctl.app.exit();
  };

  menu = () => ({
    id: 'TagPicker',
    items: this.choices.map((choice) =>
      stdMenuItem({
        id: choice.id,
        textContent: choice.label,
        left: (b) => [b.icon(icons.ArrowLeft)],
        action: () => {
          if (!this.canApply() || !choice.apply()) {
            this.ctl.notify(`Could not apply ${choice.label}`, { duration: 3000 });
          }
          this.ctl.app.closeAndExit();
        }
      })
    )
  });
}
