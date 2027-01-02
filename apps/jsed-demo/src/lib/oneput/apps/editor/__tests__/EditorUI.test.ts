import { Controller } from '@oneput/oneput';
import { assertMenuId, waitForState } from '@oneput/oneput/shared/test/index.js';
import { JsedDocument } from '@oneput/jsed';
import { afterEach, describe, expect, it } from 'vitest';
import { EditorUI } from '../EditorUI.js';

let ctl: Controller;
let root: HTMLElement;

afterEach(() => {
  ctl._destroy();
  root.remove();
});

function element(tag: string, ...children: (Node | string)[]): HTMLElement {
  const el = document.createElement(tag);
  el.append(...children);
  return el;
}

/** Start editing `children` and open the menu. */
async function startEditing(...children: HTMLElement[]) {
  root = element('div', ...children);
  document.body.append(root);
  ctl = Controller.createNull();
  const editorUI = EditorUI.createNull(ctl, { document: JsedDocument.createNull(root) });
  ctl.simulateStart(() => editorUI);
  await ctl.simulateOpenMenu();
  return editorUI;
}

const rowIds = () => (ctl.currentProps.menuItems ?? []).map((item) => item.id);

function menuClosed() {
  return waitForState(ctl, 'menu-open-change', {
    name: 'menu closed',
    reached: () => !ctl.menu.isMenuOpen,
    seen: () => `isMenuOpen=${ctl.menu.isMenuOpen}`
  });
}

/** The text of the current notification, if any. */
const notification = () => JSON.stringify(ctl.currentProps.injectUI) ?? '';

const paragraphs = () => Array.from(root.querySelectorAll('p'), (p) => p.textContent?.trim());

async function openPicker(commandId: string) {
  const picker = assertMenuId(ctl, 'TagPicker');
  ctl.simulateMenuItemClick(commandId);
  await picker;
}

describe('EditorUI', () => {
  it('lists the commands for a focused paragraph', async () => {
    // arrange & act
    await startEditing(element('p', 'foo'));

    // assert
    expect(rowIds()).toEqual([
      'EDIT_TEXT',
      'DELETE',
      'CUT',
      'COPY',
      'INSERT_BEFORE',
      'INSERT_AFTER',
      'INSERT_WITHIN',
      'CONVERT'
    ]);
  });

  it('pins implicit line conversion at the top', async () => {
    // arrange
    const section = element('div', 'loose text', element('p', 'foo'));
    const editorUI = await startEditing(section);
    const implicitLine = section.firstElementChild as HTMLElement;
    const rendered = assertMenuId(ctl, 'EditDocument');

    // act
    editorUI.editor.nav.FOCUS(implicitLine);
    await rendered;

    // assert
    expect(rowIds()[0]).toBe('CONVERT_IMPLICIT_LINE');
    expect(rowIds()).not.toContain('CONVERT');
  });

  it('copies, then pastes after with a shortcut', async () => {
    // arrange
    await startEditing(element('p', 'foo'));
    const closed = menuClosed();

    // act
    ctl.simulateMenuItemClick('COPY');
    await closed;
    await ctl.simulateKey('v', { ctrlKey: true });
    await ctl.simulateKey('a');

    // assert
    expect(Array.from(root.querySelectorAll('p'), (p) => p.textContent?.trim())).toEqual([
      'foo',
      'foo'
    ]);
  });

  it('Escape cancels a pending paste', async () => {
    // arrange
    const editorUI = await startEditing(element('p', 'foo'));
    const closed = menuClosed();
    ctl.simulateMenuItemClick('COPY');
    await closed;

    // act
    await ctl.simulateKey('Escape');

    // assert
    expect(editorUI.editor.focusOps.canPaste()).toBe(false);
  });

  it('converts the focused element with the tag picker', async () => {
    // arrange
    const editorUI = await startEditing(element('p', 'foo'));
    const picker = assertMenuId(ctl, 'TagPicker');
    ctl.simulateMenuItemClick('CONVERT');
    await picker;
    const closed = menuClosed();

    // act
    ctl.simulateMenuItemClick('div');
    await closed;

    // assert
    expect(root.firstElementChild?.tagName).toBe('DIV');
    expect(ctl.app.isCurrent(editorUI)).toBe(true);
  });

  it('changes nothing when the tag picker is cancelled', async () => {
    // arrange
    const editorUI = await startEditing(element('p', 'foo'));
    await openPicker('CONVERT');
    const closed = menuClosed();

    // act
    await ctl.simulateKey('Escape');
    await closed;

    // assert
    expect(root.firstElementChild?.tagName).toBe('P');
    expect(ctl.app.isCurrent(editorUI)).toBe(true);
  });

  it('hands the input back to the cursor when wrapping is cancelled', async () => {
    // arrange
    const editorUI = await startEditing(element('p', 'foo'));
    const editing = menuClosed();
    ctl.simulateMenuItemClick('EDIT_TEXT');
    await editing;
    await ctl.simulateOpenMenu();
    await openPicker('WRAP_SELECTION');
    const closed = menuClosed();

    // act
    await ctl.simulateKey('Escape');
    await closed;

    // assert
    expect(ctl.app.isCurrent(editorUI)).toBe(true);
    expect(editorUI.editor.isEditing()).toBe(true);
    expect(ctl.input.getInputValue()).toBe('foo');
  });

  it('refuses a tag choice after FOCUS moves', async () => {
    // arrange
    const other = element('p', 'bar');
    const editorUI = await startEditing(element('p', 'foo'), other);
    await openPicker('CONVERT');
    editorUI.editor.nav.FOCUS(other);
    const closed = menuClosed();

    // act
    ctl.simulateMenuItemClick('div');

    // assert
    expect(notification()).toContain('Could not apply <div>');
    await closed;
    expect(Array.from(root.children, (el) => el.tagName)).toEqual(['P', 'P']);
  });

  it('deletes after confirmation', async () => {
    // arrange
    await startEditing(element('p', 'foo'), element('p', 'bar'));
    ctl.simulateMenuItemClick('DELETE');
    const closed = menuClosed();

    // act
    await ctl.simulateKey('Enter');
    await closed;

    // assert
    expect(paragraphs()).toEqual(['bar']);
  });

  it('keeps the element when deletion is cancelled', async () => {
    // arrange
    await startEditing(element('p', 'foo'), element('p', 'bar'));
    ctl.simulateMenuItemClick('DELETE');

    // act
    await ctl.simulateKey('Escape');

    // assert
    expect(paragraphs()).toEqual(['foo', 'bar']);
  });

  it('refuses to delete after FOCUS moves during confirmation', async () => {
    // arrange
    const other = element('p', 'bar');
    const editorUI = await startEditing(element('p', 'foo'), other);
    ctl.simulateMenuItemClick('DELETE');
    editorUI.editor.nav.FOCUS(other);

    // act
    await ctl.simulateKey('Enter');

    // assert
    expect(notification()).toContain('Could not delete element');
    expect(paragraphs()).toEqual(['foo', 'bar']);
  });

  it('hides commands that change a read-only document', async () => {
    // arrange
    const editorUI = await startEditing(element('p', 'foo'));

    // act
    editorUI.editor.setReadOnly(true);
    await assertMenuId(ctl, 'EditDocument');

    // assert
    expect(rowIds()).toEqual([]);
  });

  it.each(['INSERT_BEFORE', 'INSERT_AFTER', 'INSERT_WITHIN', 'CONVERT'])(
    'refuses a %s choice once read-only',
    async (commandId) => {
      // arrange
      const editorUI = await startEditing(element('p', 'foo'));
      await openPicker(commandId);
      const choice = ctl.currentProps.menuItems![0].id;
      const before = root.innerHTML;
      editorUI.editor.setReadOnly(true);

      // act
      ctl.simulateMenuItemClick(choice);

      // assert
      expect(notification()).toContain('Could not apply');
      expect(root.innerHTML).toBe(before);
    }
  );

  it('cleans up the editor when the controller is destroyed', async () => {
    // arrange
    const editorUI = await startEditing(element('div', 'loose text', element('p', 'foo')));

    // act
    ctl._destroy();

    // assert
    expect(root.innerHTML).toBe('<div>loose text<p class="">foo</p></div>');
    expect(editorUI.editor.nav.getFocus()).toBeNull();
  });
});

/** Edit a paragraph of `text`, with the CURSOR on its first TOKEN and the menu closed. */
async function editText(text: string) {
  const editorUI = await startEditing(element('p', text));
  const closed = menuClosed();
  ctl.simulateMenuItemClick('EDIT_TEXT');
  await closed;
  return editorUI;
}

async function clickCommand(commandId: string) {
  await ctl.simulateOpenMenu();
  const closed = menuClosed();
  ctl.simulateMenuItemClick(commandId);
  await closed;
}

/** The paragraph as saved, without retained deletion markers. */
const saved = (editorUI: EditorUI) =>
  editorUI.editor.serializeElement(root.querySelector('p')!)._unsafeUnwrap();

const shortcut = (key: string) => ctl.simulateKey(key, { ctrlKey: true });

describe('EditorUI CURSOR clipboard', () => {
  it('lists paste rows only once something is copied', async () => {
    // arrange
    await editText('foo bar');
    await ctl.simulateOpenMenu();
    const before = rowIds();
    const closed = menuClosed();
    ctl.simulateMenuItemClick('COPY');
    await closed;

    // act
    await ctl.simulateOpenMenu();

    // assert
    const pasteRows = ['PASTE_BEFORE', 'PASTE_AFTER', 'PASTE_OVER', 'CANCEL_PASTE'];
    expect(before).toEqual(expect.arrayContaining(['CUT', 'COPY']));
    expect(before.filter((id) => pasteRows.includes(id!))).toEqual([]);
    expect(rowIds()).toEqual(expect.arrayContaining(['CUT', 'COPY', ...pasteRows]));
  });

  it.each([
    ['PASTE_BEFORE', 'foo foo bar'],
    ['PASTE_AFTER', 'foo bar foo'],
    ['PASTE_OVER', 'foo foo']
  ])('copies, then applies %s from the menu', async (commandId, expected) => {
    // arrange
    const editorUI = await editText('foo bar');
    await clickCommand('COPY');
    await ctl.simulateKey('l', { ctrlKey: true });

    // act
    await clickCommand(commandId);

    // assert
    expect(saved(editorUI)).toBe(expected);
  });

  it('cuts a SELECTION from the menu', async () => {
    // arrange
    const editorUI = await editText('foo bar baz');
    await ctl.simulateKey('l', { ctrlKey: true, shiftKey: true });

    // act
    await clickCommand('CUT');

    // assert
    expect(saved(editorUI)).toBe('baz');
  });

  it('cancels a pending paste from the menu', async () => {
    // arrange
    const editorUI = await editText('foo');
    await clickCommand('COPY');

    // act
    await clickCommand('CANCEL_PASTE');

    // assert
    expect(editorUI.editor.cursorOps.canPaste()).toBe(false);
  });

  it('copies with a shortcut, then pastes after', async () => {
    // arrange
    const editorUI = await editText('foo bar');
    await shortcut('c');

    // act
    await shortcut('v');

    // assert
    expect(saved(editorUI)).toBe('foo foo bar');
  });

  it('pastes over a SELECTION with a shortcut', async () => {
    // arrange
    const editorUI = await editText('foo bar baz');
    await shortcut('c');
    await ctl.simulateKey('l', { ctrlKey: true });
    await ctl.simulateKey('l', { ctrlKey: true, shiftKey: true });

    // act
    await shortcut('v');

    // assert
    expect(saved(editorUI)).toBe('foo foo');
  });

  it('cuts with a shortcut', async () => {
    // arrange
    const editorUI = await editText('foo bar');

    // act
    await shortcut('x');

    // assert
    expect(saved(editorUI)).toBe('bar');
    expect(editorUI.editor.cursorOps.canPaste()).toBe(true);
  });

  it.each(['c', 'x'])('leaves a partial highlight to the browser: %s', async (key) => {
    // arrange
    const editorUI = await editText('foo');
    editorUI.editor.cursorOps.copy();
    expect(editorUI.editor.cursorOps.canPaste()).toBe(true);
    await ctl.input.selectRange(0, 2);

    // act
    const event = await shortcut(key);
    const pasteEvent = await shortcut('v');

    // assert
    expect(event.defaultPrevented).toBe(false);
    expect(editorUI.editor.cursorOps.canPaste()).toBe(false);
    expect(pasteEvent.defaultPrevented).toBe(false);
    expect(paragraphs()).toEqual(['foo']);
  });

  it('leaves paste to the browser with nothing copied', async () => {
    // arrange
    await editText('foo');

    // act
    const event = await shortcut('v');

    // assert
    expect(event.defaultPrevented).toBe(false);
  });

  it('Escape cancels a pending paste and keeps editing', async () => {
    // arrange
    const editorUI = await editText('foo');
    await shortcut('c');

    // act
    await ctl.simulateKey('Escape');

    // assert
    expect(editorUI.editor.cursorOps.canPaste()).toBe(false);
    expect(editorUI.editor.isEditing()).toBe(true);
  });

  it('restores the FOCUS shortcuts after Stop editing', async () => {
    // arrange
    const editorUI = await editText('foo');

    // act
    await clickCommand('STOP_EDITING');
    await shortcut('c');

    // assert
    expect(editorUI.editor.focusOps.canPaste()).toBe(true);
  });
});

/** The clipboard chip's icon, text and hint, if it is showing. */
function chip() {
  const found = ctl.currentProps.innerUI?.children?.find(
    (child) => child && child.id === 'clipboard-chip'
  );
  return found && found.type === 'hflex' ? JSON.stringify(found.children) : undefined;
}

describe('EditorUI clipboard chip', () => {
  it('is absent with nothing copied', async () => {
    // arrange & act
    await editText('foo bar');

    // assert
    expect(chip()).toBeUndefined();
  });

  it.each([
    ['copy', 'c'],
    ['cut', 'x']
  ])('shows the preview after %s', async (_, key) => {
    // arrange
    await editText('foo bar');

    // act
    await shortcut(key);

    // assert
    expect(chip()).toContain('"textContent":"foo"');
  });

  it('goes when Escape cancels the paste', async () => {
    // arrange
    await editText('foo bar');
    await shortcut('c');
    expect(chip()).toBeDefined();

    // act
    await ctl.simulateKey('Escape');

    // assert
    expect(chip()).toBeUndefined();
  });
});
