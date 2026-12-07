// @vitest-environment jsdom
import { Controller, currentValue, type MenuItem } from '@oneput/oneput';
import { appObjectActor } from '@oneput/oneput/shared/declarative/appObjectActor.js';
import { WordFilter } from '@oneput/oneput/shared/filters/WordFilter.js';
import {
  inputFocusSettled,
  swapInputElement,
  waitFor,
  waitForState
} from '@oneput/oneput/shared/test/index.js';
import type { FChildParams } from '@oneput/oneput';
import { mountOneput } from '@oneput/oneput/shared/test/mountOneput.js';
import { OneputAction } from '@oneput/oneput/shared/actions/OneputAction.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { safeHtmlText } from '@oneput/safe-html';
import { createActor } from 'xstate';
import { Layout, viewLayouts } from '../../../common/layout.js';
import { DemoDocument } from '../../katex/katex.js';
import { createContent } from '../content.js';
import { KatexFormula } from '../KatexFormula.js';
import { createMachine } from '../machine.js';

// tinykeys maps $mod to Meta on a mac and to Control elsewhere.
const mod = /Mac|iPod|iPhone|iPad/.test(navigator.platform) ? { metaKey: true } : { ctrlKey: true };

const controllers: Controller[] = [];
const cleanups: (() => void)[] = [];

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  for (const ctl of controllers) ctl._destroy();
  controllers.length = 0;
});

function row(ctl: Controller, id: string): MenuItem | undefined {
  return ctl.currentProps.menuItems?.find((item) => item.id === id);
}

/** Type a valid formula, so the Insert row is enabled and can get focus. */
async function typeFormula(ctl: Controller) {
  const valid = sendShows(ctl, { disabled: false });
  await ctl.input.typeText('x');
  await valid;
}

/** The HTML that the preview row shows now. */
function preview(ctl: Controller) {
  return currentValue(childById(row(ctl, 'katex-preview'), 'katex-preview-formula')?.htmlContent);
}

function previewText(ctl: Controller) {
  const html = preview(ctl);
  return html ? safeHtmlText(html) : undefined;
}

/** The value that attribute `name` of row `id` has now. */
function rowAttr(ctl: Controller, id: string, name: string) {
  return currentValue(row(ctl, id)?.attr?.[name]);
}

/** The text that the help row shows now. */
function help(ctl: Controller) {
  return textsIn(row(ctl, 'katex-instructions')).find(Boolean) ?? '';
}

/** Every textContent in `node` and its nested children. */
function textsIn(node: unknown): unknown[] {
  if (!node || typeof node !== 'object') return [];
  const n = node as { textContent?: unknown; children?: unknown };
  const own = n.textContent === undefined ? [] : [currentValue(n.textContent as never)];
  const kids = Array.isArray(n.children) ? n.children.flatMap(textsIn) : [];
  return [...own, ...kids];
}

/** Find the child titled `title` in a layout tree. */
function titled(node: unknown, title: string): FChildParams | undefined {
  if (typeof node !== 'object' || node === null) return undefined;
  const child = node as FChildParams & { children?: unknown };
  if (child.attr?.title === title) return child;
  const children = Array.isArray(child.children) ? child.children : [];
  for (const next of children) {
    const found = titled(next, title);
    if (found) return found;
  }
  return undefined;
}

/** Find the child with `id` in a tree. */
function childById(node: unknown, id: string): FChildParams | undefined {
  if (typeof node !== 'object' || node === null) return undefined;
  const child = node as FChildParams & { children?: unknown };
  if (child.id === id) return child;
  const children = Array.isArray(child.children) ? child.children : [];
  for (const next of children) {
    const found = childById(next, id);
    if (found) return found;
  }
  return undefined;
}

/** The text of the key hint that row `id` shows. */
function hint(ctl: Controller, id: string) {
  const html = currentValue(childById(row(ctl, id), `${id}-binding-hint`)?.htmlContent);
  return html ? safeHtmlText(html) : undefined;
}

function sendDisabled(ctl: Controller) {
  return titled(ctl.currentProps.inputUI?.right, 'Send')?.attr?.disabled;
}

/** Wait until a refresh reaches `reached`. Call it before the step that leads there. */
function viewShows(ctl: Controller, name: string, reached: () => boolean) {
  return waitForState(ctl, 'set-menu-items', {
    name,
    reached,
    seen: () => `preview ${previewText(ctl)}, help ${help(ctl)}`
  });
}

/** Wait until a layout redraw shows the Send button in this state. */
function sendShows(ctl: Controller, { disabled }: { disabled: boolean }) {
  return waitForState(ctl, 'set-layout-ui', {
    name: disabled ? 'Send to be disabled' : 'Send to be enabled',
    reached: () => sendDisabled(ctl) === disabled,
    seen: () => `disabled ${sendDisabled(ctl)}`
  });
}

/** The ID of the row with menu focus. */
function focusedRow(ctl: Controller) {
  const index = ctl.currentProps.menuItemFocus?.[0] ?? -1;
  return ctl.currentProps.menuItems?.[index]?.id;
}

/** Wait until the textarea has native focus, or has lost it. */
function inputFocused(ctl: Controller, focused: boolean) {
  return waitForState(ctl, 'input-focus-change', {
    name: focused ? 'the textarea to have focus' : 'the textarea to lose focus',
    reached: () => ctl.input.isFocused === focused,
    seen: () => `focused ${ctl.input.isFocused}`
  });
}

/** Wait until the row `id` has menu focus. */
function rowFocused(ctl: Controller, id: string) {
  return waitForState(ctl, 'menu-item-focus', {
    name: `row "${id}" to have menu focus`,
    reached: () => focusedRow(ctl) === id,
    seen: () => `row "${focusedRow(ctl)}"`
  });
}

/** Press $mod+`key` (j: next, k: previous) until the row `id` has menu focus. */
async function focusByKeyboard(ctl: Controller, id: string, key: 'j' | 'k' = 'j') {
  for (let step = 0; step < 4 && focusedRow(ctl) !== id; step++) {
    await ctl.simulateKey(key, mod);
  }
}

/**
 * Run the KaTeX machine as an AppObject, with a page root to insert into. The
 * input is in the document, so it can get native focus. `beforeFocus` runs
 * after the first view shows, while its textarea focus waits in the queue.
 */
async function runKatex(beforeFocus: (ctl: Controller) => void = () => {}) {
  const ctl = Controller.createNull({ menuOpen: true });
  controllers.push(ctl);
  const input = ctl.currentProps.inputElement as HTMLElement;
  document.body.appendChild(input);
  ctl.onDestroy(() => input.remove());
  ctl.app.run({ layout: { layout: Layout.create, params: {} } });
  // The root menu's single-line input has focus.
  input.focus();
  const page = document.createElement('div');
  const doc = DemoDocument.createNull(page);
  const formula = new KatexFormula(doc);
  const actor = createActor(createMachine(doc, formula));
  const shown = viewShows(ctl, 'the empty preview', () => previewText(ctl) === '(preview)');
  const settled = inputFocusSettled(ctl, { move: 'focus', ran: true });
  ctl.app.run(appObjectActor(ctl, actor, createContent(formula), viewLayouts));
  // The view sets the rows, then queues the textarea focus.
  await shown;
  beforeFocus(ctl);
  // Let the queued focus run, thus it cannot reach the test's steps.
  await settled;
  return { ctl, page };
}

describe('declarative KaTeX AppObject', () => {
  it('shows a preview of valid katex and keeps it while the source is invalid', async () => {
    // arrange
    const { ctl } = await runKatex();
    const disabledAtStart = sendDisabled(ctl);
    await typeFormula(ctl);
    const validHtml = preview(ctl);
    const insertDisabled = rowAttr(ctl, 'katex-insert', 'disabled');
    const invalid = sendShows(ctl, { disabled: true });

    // act
    await ctl.input.typeText('^');
    await invalid;

    // assert
    expect(disabledAtStart).toBe(true);
    expect(insertDisabled).toBe(false);
    expect(previewText(ctl)).not.toBe('(preview)');
    expect(preview(ctl)).toBe(validHtml);
    expect(help(ctl)).toContain('Invalid katex');
    expect(rowAttr(ctl, 'katex-insert', 'disabled')).toBe(true);
  });

  it('toggles display mode from its row and from $mod+d', async () => {
    // arrange
    const { ctl } = await runKatex();

    // act
    ctl.simulateMenuItemClick('katex-display-mode');
    const afterClick = rowAttr(ctl, 'katex-display-mode', 'aria-checked');
    await ctl.simulateKey('d', mod);

    // assert
    expect(afterClick).toBe('true');
    expect(rowAttr(ctl, 'katex-display-mode', 'aria-checked')).toBe('false');
  });

  it('inserts a display formula with $mod+Enter and clears the input', async () => {
    // arrange
    const { ctl, page } = await runKatex();
    const declined = await ctl.simulateKey('Enter', mod);
    await ctl.simulateKey('d', mod);
    await typeFormula(ctl);
    const cleared = sendShows(ctl, { disabled: true });

    // act
    const inserted = await ctl.simulateKey('Enter', mod);
    await cleared;

    // assert
    expect(declined.defaultPrevented).toBe(false);
    expect(inserted.defaultPrevented).toBe(true);
    expect(page.querySelector('.katex-display')).not.toBeNull();
    expect(page.querySelector('p')).toBeNull();
    expect(previewText(ctl)).toBe('(preview)');
    expect(rowAttr(ctl, 'katex-display-mode', 'aria-checked')).toBe('true');
    expect(ctl.input.getInputValue()).toBe('');
  });
});

describe('declarative KaTeX in a mounted Oneput', () => {
  /** Mount the KaTeX AppObject with the menu open, as the demo page does. */
  async function mountKatex() {
    const { ctl, target, unmount } = mountOneput();
    cleanups.push(unmount);
    // The demo sets a default filter, and the view turns it off.
    ctl.menu.setDefaultFilter(WordFilter.create().filter);
    const opened = waitForState(ctl, 'menu-open-change', {
      name: 'the menu to open',
      reached: () => ctl.menu.isMenuOpen === true,
      seen: () => `open ${ctl.menu.isMenuOpen}`
    });
    ctl.menu.openMenu();
    await opened;
    ctl.app.run({ layout: { layout: Layout.create, params: {} } });
    const doc = DemoDocument.createNull();
    const formula = new KatexFormula(doc);
    const actor = createActor(createMachine(doc, formula));
    const settled = inputFocusSettled(ctl, { move: 'focus', ran: true, pending: false });
    ctl.app.run(appObjectActor(ctl, actor, createContent(formula), viewLayouts));
    await settled;
    const find = (selector: string) => target.querySelector<HTMLElement>(selector);
    const shown = () => ({
      formula: find('#katex-preview .katex') !== null,
      display: find('#katex-preview .katex-display') !== null,
      checked: find('#katex-display-mode')?.getAttribute('aria-checked'),
      insertDisabled: find('#katex-insert')?.hasAttribute('disabled'),
      sendDisabled: find('[title="Send"]')?.hasAttribute('disabled')
    });
    return {
      ctl,
      find,
      shown,
      /** Wait until the DOM shows `expected`. */
      domShows: (expected: ReturnType<typeof shown>) =>
        waitFor(
          (onChange) => {
            const observer = new MutationObserver(onChange);
            observer.observe(target, { subtree: true, childList: true, attributes: true });
            return () => observer.disconnect();
          },
          {
            name: JSON.stringify(expected),
            reached: () => JSON.stringify(shown()) === JSON.stringify(expected),
            seen: () => JSON.stringify(shown())
          }
        )
    };
  }

  let mounted: Awaited<ReturnType<typeof mountKatex>>;

  // The first full render of Oneput in jsdom takes most of the time, about
  // 250ms, and much longer on a busy machine. In a hook it does not count
  // against the test timeout. The updates take about 30ms.
  beforeEach(async () => {
    mounted = await mountKatex();
  });

  it('updates the DOM in place as the user types and toggles, with no menu rebuild', async () => {
    // arrange
    const { ctl, find, shown, domShows } = mounted;
    const atStart = shown();
    const nodes = () => ['#katex-preview', '#katex-insert', '#katex-display-mode'].map(find);
    const nodesAtStart = nodes();
    const menuUpdates: string[] = [];
    ctl.events.on('set-menu-items', ({ cause }) => menuUpdates.push(cause));
    const valid = {
      formula: true,
      display: false,
      checked: 'false',
      insertDisabled: false,
      sendDisabled: false
    };
    const typed = domShows(valid);

    // act
    await ctl.input.typeText('x^2');
    await typed;
    const toggled = domShows({ ...valid, display: true, checked: 'true' });
    // As a click in a browser: the textarea loses focus before the row runs.
    const blurred = inputFocused(ctl, false);
    find('textarea')?.blur();
    await blurred;
    const focusedBeforeClick = ctl.input.isFocused;
    // The update applies the textarea focus in a later task, thus after any rebuild.
    const settled = inputFocusSettled(ctl, { move: 'focus', ran: true });
    find('#katex-display-mode')?.click();
    await Promise.all([toggled, settled]);

    // assert
    expect(atStart).toEqual({
      formula: false,
      display: false,
      checked: 'false',
      insertDisabled: true,
      sendDisabled: true
    });
    expect(focusedBeforeClick).toBe(false);
    expect(menuUpdates).toEqual([]);
    expect(nodesAtStart).not.toContain(null);
    nodes().forEach((node, index) => expect(node).toBe(nodesAtStart[index]));
    expect(ctl.input.isFocused).toBe(true);
    expect(focusedRow(ctl)).toBe('katex-preview');
  });
});

describe('declarative KaTeX focus (INPUT_ROW)', () => {
  it('keeps typing when the textarea replaces the focused input at start', async () => {
    // arrange
    const changes: boolean[] = [];
    const pending: boolean[] = [];

    // act
    const { ctl } = await runKatex((ctl) => {
      // As in a browser: the textarea replaces the focused input before the
      // queued focus runs, and the old input's removal blurs it.
      ctl.input.subscribeFocusChange((focused) => changes.push(focused));
      ctl.events.on('input-focus-settled', (payload) => pending.push(payload.pending));
      swapInputElement(ctl, 'textarea');
    });

    // assert
    // No follow-up move waits, thus the focus trace is complete.
    expect(pending).toEqual([false]);
    expect(changes).toEqual([false, true]);
    expect(ctl.currentProps.inputElement?.tagName).toBe('TEXTAREA');
    expect(ctl.input.isFocused).toBe(true);
    expect(focusedRow(ctl)).toBe('katex-preview');
  });

  it('starts with the textarea and the preview row focused', async () => {
    // arrange
    const { ctl } = await runKatex();

    // assert
    expect(ctl.input.isFocused).toBe(true);
    expect(focusedRow(ctl)).toBe('katex-preview');
  });

  it('blurs the textarea on keyboard focus of Insert and focuses it again on the preview', async () => {
    // arrange
    const { ctl } = await runKatex();
    await typeFormula(ctl);
    const blurred = inputFocused(ctl, false);
    await focusByKeyboard(ctl, 'katex-insert');
    await blurred;
    const rowAfterMove = focusedRow(ctl);
    const refocused = inputFocused(ctl, true);

    // act
    await focusByKeyboard(ctl, 'katex-preview', 'k');
    await refocused;

    // assert
    expect(rowAfterMove).toBe('katex-insert');
    expect(focusedRow(ctl)).toBe('katex-preview');
    expect(ctl.input.isFocused).toBe(true);
  });

  it('moves menu focus back to the preview when the user focuses the textarea', async () => {
    // arrange
    const { ctl } = await runKatex();
    await typeFormula(ctl);
    const blurred = inputFocused(ctl, false);
    await focusByKeyboard(ctl, 'katex-insert');
    await blurred;
    const onPreview = rowFocused(ctl, 'katex-preview');

    // act
    (ctl.currentProps.inputElement as HTMLElement).focus();
    await onPreview;

    // assert
    expect(focusedRow(ctl)).toBe('katex-preview');
  });

  it('inserts on Enter from the keyboard-focused Insert row and returns to typing', async () => {
    // arrange
    const { ctl, page } = await runKatex();
    await typeFormula(ctl);
    const blurred = inputFocused(ctl, false);
    await focusByKeyboard(ctl, 'katex-insert');
    await blurred;
    const rowBeforeEnter = focusedRow(ctl);
    const refocused = inputFocused(ctl, true);
    const onPreview = rowFocused(ctl, 'katex-preview');

    // act
    const enter = await ctl.simulateKey('Enter');
    await Promise.all([refocused, onPreview]);

    // assert
    expect(rowBeforeEnter).toBe('katex-insert');
    expect(enter.defaultPrevented).toBe(true);
    expect(page.querySelector('.katex')).not.toBeNull();
    expect(ctl.input.isFocused).toBe(true);
    expect(focusedRow(ctl)).toBe('katex-preview');
  });

  it('writes a newline on Enter while typing, also with Insert under the pointer', async () => {
    // arrange
    const { ctl, page } = await runKatex();
    await typeFormula(ctl);
    const index = ctl.currentProps.menuItems?.findIndex((item) => item.id === 'katex-insert');
    ctl.menu.focusMenuItemByIndex(index as number, false, 'pointer');
    const rowUnderPointer = focusedRow(ctl);

    // act
    const enter = await ctl.simulateKey('Enter');

    // assert
    expect(rowUnderPointer).toBe('katex-insert');
    expect(enter.defaultPrevented).toBe(false);
    expect(page.querySelector('.katex')).toBeNull();
  });

  it('keeps the textarea and focuses the preview after a click on Insert while typing', async () => {
    // arrange
    const { ctl, page } = await runKatex();
    await typeFormula(ctl);
    // The click moves menu focus to Insert. After the command, the adapter
    // applies the focus of `typing` again.
    const onPreview = rowFocused(ctl, 'katex-preview');

    // act
    ctl.simulateMenuItemClick('katex-insert');
    await onPreview;

    // assert
    expect(page.querySelector('.katex')).not.toBeNull();
    expect(ctl.input.isFocused).toBe(true);
    expect(focusedRow(ctl)).toBe('katex-preview');
  });

  it('focuses the textarea again after a click on Insert', async () => {
    // arrange
    const { ctl, page } = await runKatex();
    await typeFormula(ctl);
    // A click on a row blurs the textarea before the click runs the row.
    const blurred = inputFocused(ctl, false);
    (ctl.currentProps.inputElement as HTMLElement).blur();
    await blurred;
    const refocused = inputFocused(ctl, true);

    // act
    ctl.simulateMenuItemClick('katex-insert');
    await refocused;

    // assert
    expect(page.querySelector('.katex')).not.toBeNull();
    expect(ctl.input.isFocused).toBe(true);
    expect(focusedRow(ctl)).toBe('katex-preview');
  });
});

describe('declarative KaTeX focus with no new snapshot', () => {
  it('focuses the textarea and the preview again after a click on Display mode', async () => {
    // arrange
    const { ctl } = await runKatex();
    const blurred = inputFocused(ctl, false);
    (ctl.currentProps.inputElement as HTMLElement).blur();
    await blurred;
    const refocused = inputFocused(ctl, true);

    // act
    ctl.simulateMenuItemClick('katex-display-mode');
    await refocused;

    // assert
    expect(ctl.input.isFocused).toBe(true);
    expect(focusedRow(ctl)).toBe('katex-preview');
  });

  it('moves menu focus off Insert when the source becomes invalid', async () => {
    // arrange
    const { ctl } = await runKatex();
    await typeFormula(ctl);
    ctl.menu.focusMenuItemById('katex-insert', 'pointer');
    const rowUnderPointer = focusedRow(ctl);
    const onPreview = rowFocused(ctl, 'katex-preview');

    // act
    await ctl.input.typeText('^');
    await onPreview;

    // assert
    expect(rowUnderPointer).toBe('katex-insert');
    expect(focusedRow(ctl)).toBe('katex-preview');
  });
});

describe('declarative KaTeX key hints', () => {
  /** Wait until a menu refresh shows the Display mode key hint, or now if it does. */
  function displayModeHintShown(ctl: Controller) {
    const state = {
      name: 'the Display mode key hint',
      reached: () => hint(ctl, 'katex-display-mode') !== undefined,
      seen: () => `hint ${hint(ctl, 'katex-display-mode')}`
    };
    return state.reached() ? Promise.resolve() : waitForState(ctl, 'set-menu-items', state);
  }

  it('shows the submit and display mode keys at start', async () => {
    // arrange
    const { ctl } = await runKatex();

    // act
    // The first render reads the keys before Oneput sets $mod+d; its event redraws.
    await displayModeHintShown(ctl);

    // assert
    expect(ctl.input.getPlaceholder()).toBe('Type some katex and hit $mod+Enter...');
    expect(help(ctl)).toContain('insert it with $mod+Enter or Send');
    // $mod shows as the platform's key, Ctrl or ⌘.
    expect(hint(ctl, 'katex-insert')).toMatch(/Enter$/);
    expect(hint(ctl, 'katex-display-mode')).toMatch(/d$/);
  });

  it('shows a new submit key after a rebind, and no key when it has none', async () => {
    // arrange
    const { ctl } = await runKatex();
    await displayModeHintShown(ctl);
    const insertHint = hint(ctl, 'katex-insert');
    const defaults = ctl.keys.getDefaultBindings();
    const rebind = (bindings: string[]) =>
      ctl.keys.setDefaultBindings({
        ...defaults,
        [OneputAction.SUBMIT]: { ...defaults[OneputAction.SUBMIT], bindings }
      });
    // A rebind resets to the default keys, thus $mod+d is gone until Oneput
    // sets this app's actions again, and their event redraws.
    const placeholderShows = (text: string) =>
      viewShows(
        ctl,
        `placeholder "${text}" with the Display mode hint`,
        () => ctl.input.getPlaceholder() === text && hint(ctl, 'katex-display-mode') !== undefined
      );
    const rebound = placeholderShows('Type some katex and hit $mod+i...');

    // act
    rebind(['$mod+i']);
    await rebound;
    const atRebind = { help: help(ctl), insertHint: hint(ctl, 'katex-insert') };
    const unbound = placeholderShows('Type some katex...');
    rebind([]);
    await unbound;

    // assert
    expect(atRebind.help).toContain('insert it with $mod+i or Send');
    expect(insertHint).toMatch(/Enter$/);
    expect(atRebind.insertHint).toMatch(/i$/);
    expect(help(ctl)).toContain('insert it with Send');
    expect(hint(ctl, 'katex-insert')).toBeUndefined();
    expect(hint(ctl, 'katex-display-mode')).toMatch(/d$/);
  });
});
