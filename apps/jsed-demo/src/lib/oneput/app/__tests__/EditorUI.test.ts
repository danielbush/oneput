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
