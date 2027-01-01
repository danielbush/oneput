import type { Controller } from '@oneput/oneput';
import { stdMenuItem } from '@oneput/oneput/shared/ui/menuItems/stdMenuItem.js';
import { taxonomy, type Editor, type ElementInsertOption } from '@oneput/jsed';
import { icons } from '../../shared/icons.js';
import { TagPicker, type TagChoice } from './tagPicker.js';

function isOnImplicitLine(editor: Editor): boolean {
  const focus = editor.nav.getFocus();
  return !!focus && taxonomy.isImplicitLine(focus);
}

/** A menu row, shown while `canRun` holds, that opens a {@link TagPicker}. */
function pickerCommand(
  ctl: Controller,
  editor: Editor,
  {
    id,
    title,
    icon,
    canRun,
    choices
  }: {
    id: string;
    title: string;
    icon: string;
    canRun: () => boolean;
    choices: () => TagChoice[];
  }
) {
  return (
    canRun() &&
    stdMenuItem({
      id,
      textContent: title,
      left: (b) => [b.icon(icon)],
      action: () => {
        const focus = editor.nav.getFocus();
        const cursor = editor.getCursor();
        const canApply = () =>
          editor.nav.getFocus() === focus && editor.getCursor() === cursor && canRun();
        ctl.app.run(TagPicker.create(ctl, { title, choices: choices(), canApply }));
      }
    })
  );
}

const convertChoices = (editor: Editor) => (): TagChoice[] =>
  editor.focusOps.getConversionCandidates().map((tagName) => ({
    id: tagName,
    label: `<${tagName}>`,
    apply: () => editor.focusOps.convert(tagName)
  }));

const insertChoices = (
  editor: Editor,
  options: ElementInsertOption[],
  insert: (spec: ElementInsertOption['spec']) => boolean
): TagChoice[] =>
  options.map((option, index) => ({
    // Option ids repeat across content categories.
    id: `${option.id}-${index}`,
    label: option.label,
    apply: () => !editor.readOnly && insert(option.spec)
  }));

const canConvert = (editor: Editor) =>
  editor.focusOps.canConvert() && editor.focusOps.getConversionCandidates().length > 0;

/** The row pinned above the others while FOCUS is on an IMPLICIT_LINE. */
export function implicitLineCommands(ctl: Controller, editor: Editor) {
  return [
    pickerCommand(ctl, editor, {
      id: 'CONVERT_IMPLICIT_LINE',
      title: 'Convert implicit line...',
      icon: icons.CodeXml,
      canRun: () => isOnImplicitLine(editor) && canConvert(editor),
      choices: convertChoices(editor)
    })
  ];
}

/** Menu rows that ask for a tag. */
export function tagCommands(ctl: Controller, editor: Editor) {
  const { focusOps } = editor;
  const cursor = editor.getCursor();

  return [
    cursor &&
      pickerCommand(ctl, editor, {
        id: 'WRAP_SELECTION',
        title: 'Wrap selection...',
        icon: icons.SquareCode,
        canRun: () => cursor.canWrap(),
        choices: () =>
          cursor.getWrapCandidates().map((tagName) => ({
            id: tagName,
            label: `<${tagName}>`,
            apply: () => !!cursor.wrap(tagName)
          }))
      }),
    pickerCommand(ctl, editor, {
      id: 'INSERT_BEFORE',
      title: 'Insert before...',
      icon: icons.Plus,
      canRun: () => !editor.readOnly && focusOps.canInsertBefore(),
      choices: () =>
        insertChoices(editor, focusOps.getInsertBeforeOptions(), (spec) =>
          focusOps.insertNewBefore(spec)
        )
    }),
    pickerCommand(ctl, editor, {
      id: 'INSERT_AFTER',
      title: 'Insert after...',
      icon: icons.Plus,
      canRun: () => !editor.readOnly && focusOps.canInsertAfter(),
      choices: () =>
        insertChoices(editor, focusOps.getInsertAfterOptions(), (spec) =>
          focusOps.insertNewAfter(spec)
        )
    }),
    pickerCommand(ctl, editor, {
      id: 'INSERT_WITHIN',
      title: 'Insert within...',
      icon: icons.Plus,
      canRun: () => !editor.readOnly && focusOps.canAppend(),
      choices: () =>
        insertChoices(editor, focusOps.getAppendOptions(), (spec) => focusOps.appendNew(spec))
    }),
    pickerCommand(ctl, editor, {
      id: 'CONVERT',
      title: 'Convert...',
      icon: icons.CodeXml,
      canRun: () => !isOnImplicitLine(editor) && canConvert(editor),
      choices: convertChoices(editor)
    })
  ];
}
