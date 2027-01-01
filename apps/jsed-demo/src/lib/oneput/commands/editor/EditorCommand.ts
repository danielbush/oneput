import type { Controller } from '@oneput/oneput';
import type { Editor } from '@oneput/jsed';

/** A one-shot document editor action, offered while it can run. */
export interface EditorCommand {
  readonly id: string;
  readonly text: string;
  readonly icon: string;
  readonly closeMenuOnAction?: boolean;
  canRun(editor: Editor): boolean;
  run(ctl: Controller, editor: Editor): void;
}
