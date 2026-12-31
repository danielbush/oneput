import { Controller, type AppObject } from '@oneput/oneput';
import { assertMenuId, waitForState } from '@oneput/oneput/shared/test/index.js';
import { describe, expect, test } from 'vitest';
import { PickListUI } from '../PickListUI.js';

function waitMenuClosed(ctl: Controller) {
  return waitForState(ctl, 'menu-open-change', {
    name: 'menu closed',
    reached: () => !ctl.menu.isMenuOpen,
    seen: () => `isMenuOpen=${ctl.menu.isMenuOpen}`
  });
}

async function startPicker(options?: {
  onPick?: (tag: string) => void;
  onManual?: (tag: string) => void;
}) {
  const ctl = Controller.createNull();
  ctl.ui.setLayout({ configure: () => {} });
  const parent: AppObject = { menu: () => ({ id: 'parent', items: [] }) };
  ctl.simulateStart(() => parent);
  await ctl.simulateOpenMenu();
  const picker = PickListUI.create(ctl, {
    title: 'Wrap selection...',
    prompt: 'Select wrapping element from menu...',
    candidates: [
      {
        id: 'em-0',
        text: '<em>',
        action: () => options?.onPick?.('em')
      }
    ],
    manualEntry: {
      title: 'Wrap selection...',
      prompt: 'Type tag name...',
      text: 'Type tag name...',
      action: (item) => options?.onManual?.(item)
    }
  });
  const rendered = assertMenuId(ctl, 'PickCandidate');
  ctl.app.run(picker);
  await rendered;
  return { ctl, parent, picker };
}

describe('PickListUI', () => {
  test('Escape: closes menu and exits back to parent', async () => {
    // arrange
    const { ctl, parent } = await startPicker();
    expect(ctl.app.isCurrent(parent)).toBe(false);

    // act
    const closed = waitMenuClosed(ctl);
    await ctl.simulateKey('Escape');
    await closed;

    // assert
    expect(ctl.menu.isMenuOpen).toBe(false);
    expect(ctl.app.isCurrent(parent)).toBe(true);
  });

  test('closeMenu: exits back to parent', async () => {
    // arrange
    const { ctl, parent } = await startPicker();
    expect(ctl.app.isCurrent(parent)).toBe(false);

    // act
    const closed = waitMenuClosed(ctl);
    ctl.menu.closeMenu();
    await closed;

    // assert
    expect(ctl.menu.isMenuOpen).toBe(false);
    expect(ctl.app.isCurrent(parent)).toBe(true);
  });

  test('candidate click: runs action, closes menu, and exits back to parent', async () => {
    // arrange
    const picked: string[] = [];
    const { ctl, parent } = await startPicker({ onPick: (tag) => picked.push(tag) });

    // act
    const closed = waitMenuClosed(ctl);
    ctl.simulateMenuItemClick('em-0');
    await closed;

    // assert
    expect(picked).toEqual(['em']);
    expect(ctl.menu.isMenuOpen).toBe(false);
    expect(ctl.app.isCurrent(parent)).toBe(true);
  });

  test('manual entry submit: runs action, closes menu, and exits back to parent', async () => {
    // arrange
    const entered: string[] = [];
    const { ctl, parent } = await startPicker({ onManual: (tag) => entered.push(tag) });

    // act
    ctl.simulateMenuItemClick('MANUAL_ENTRY');
    await ctl.input.setInputValue('mark');
    const closed = waitMenuClosed(ctl);
    ctl.input.runSubmitHandler();
    await closed;

    // assert
    expect(entered).toEqual(['mark']);
    expect(ctl.menu.isMenuOpen).toBe(false);
    expect(ctl.app.isCurrent(parent)).toBe(true);
  });
});
