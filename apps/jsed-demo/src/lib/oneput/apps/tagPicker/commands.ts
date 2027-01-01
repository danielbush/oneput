import { taxonomy, type Editor, type ElementInsertOption } from '@oneput/jsed';
import { icons } from '../../shared/icons.js';

/** A command that changes the document with a tag the user picks. */
export interface TagCommand {
  readonly id: string;
  readonly title: string;
  readonly icon: string;
  rowText(editor: Editor): string;
  canRun(editor: Editor): boolean;
  /** The choices on offer, each with its own id. */
  options(editor: Editor): readonly ElementInsertOption[];
  /** Returns false when the editor refused the change. */
  apply(editor: Editor, option: ElementInsertOption): boolean;
}

function isOnImplicitLine(editor: Editor): boolean {
  const focus = editor.nav.getFocus();
  return !!focus && taxonomy.isImplicitLine(focus);
}

const canConvert = (editor: Editor) =>
  editor.focusOps.canConvert() && editor.focusOps.getConversionCandidates().length > 0;

const toOption = (tagName: string): ElementInsertOption => ({
  id: tagName,
  label: `<${tagName}>`,
  spec: { tagName }
});

/** Insert option ids repeat across content categories. */
const withUniqueIds = (options: ElementInsertOption[]): ElementInsertOption[] =>
  options.map((option, index) => ({ ...option, id: `${option.id}-${index}` }));

const tagCommand = (command: Omit<TagCommand, 'rowText'>): TagCommand => ({
  ...command,
  rowText: () => command.title
});

const convertCommand = (
  id: string,
  title: string,
  canRun: (editor: Editor) => boolean
): TagCommand =>
  tagCommand({
    id,
    title,
    icon: icons.CodeXml,
    canRun,
    options: (editor) => editor.focusOps.getConversionCandidates().map(toOption),
    apply: (editor, option) => editor.focusOps.convert(option.spec.tagName)
  });

/** Converts the IMPLICIT_LINE under FOCUS into an element. */
export const convertImplicitLine: TagCommand = convertCommand(
  'CONVERT_IMPLICIT_LINE',
  'Convert implicit line...',
  (editor) => isOnImplicitLine(editor) && canConvert(editor)
);

/** The other tag commands, in menu order. */
export const tagCommands: readonly TagCommand[] = [
  tagCommand({
    id: 'WRAP_SELECTION',
    title: 'Wrap selection...',
    icon: icons.SquareCode,
    canRun: (editor) => !!editor.getCursor()?.canWrap(),
    options: (editor) => editor.getCursor()?.getWrapCandidates().map(toOption) ?? [],
    apply: (editor, option) => !!editor.getCursor()?.wrap(option.spec.tagName)
  }),
  tagCommand({
    id: 'INSERT_BEFORE',
    title: 'Insert before...',
    icon: icons.Plus,
    canRun: (editor) => !editor.readOnly && editor.focusOps.canInsertBefore(),
    options: (editor) => withUniqueIds(editor.focusOps.getInsertBeforeOptions()),
    apply: (editor, option) => editor.focusOps.insertNewBefore(option.spec)
  }),
  tagCommand({
    id: 'INSERT_AFTER',
    title: 'Insert after...',
    icon: icons.Plus,
    canRun: (editor) => !editor.readOnly && editor.focusOps.canInsertAfter(),
    options: (editor) => withUniqueIds(editor.focusOps.getInsertAfterOptions()),
    apply: (editor, option) => editor.focusOps.insertNewAfter(option.spec)
  }),
  tagCommand({
    id: 'INSERT_WITHIN',
    title: 'Insert within...',
    icon: icons.Plus,
    canRun: (editor) => !editor.readOnly && editor.focusOps.canAppend(),
    options: (editor) => withUniqueIds(editor.focusOps.getAppendOptions()),
    apply: (editor, option) => editor.focusOps.appendNew(option.spec)
  }),
  convertCommand(
    'CONVERT',
    'Convert...',
    (editor) => !isOnImplicitLine(editor) && canConvert(editor)
  )
];
