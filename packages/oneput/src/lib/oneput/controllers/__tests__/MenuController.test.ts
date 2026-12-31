import { describe, expect, it, test } from 'vitest';
import { Controller } from '../controller.js';
import { cell } from '../../lib/pull.js';
import { FocusedMenuLiveEdit } from '../../shared/behaviors/liveEdit/FocusedMenuLiveEdit.js';
import { stdMenuItem } from '../../shared/ui/menuItems/stdMenuItem.js';
import { WordFilter } from '../../shared/filters/WordFilter.js';
import type { MenuItem, MenuUpdateCause } from '../../types.js';

const item = (id: string, text: string, canFilter?: boolean) =>
  stdMenuItem({ id, textContent: text, canFilter, action: () => {} });

function waitForMenuUpdate(ctl: Controller, expectedCause: MenuUpdateCause) {
  return new Promise<void>((resolve) => {
    const stop = ctl.events.on('set-menu-items', ({ cause }) => {
      if (cause === expectedCause) {
        stop();
        resolve();
      }
    });
  });
}

const inputChangePayload = {
  evt: new InputEvent('input'),
  value: 'a',
  beforeValue: '',
  range: [1, 1] as [number, number],
  beforeRange: [0, 0] as [number, number],
  cause: 'user' as const
};

describe('MenuController', () => {
  describe('menu updates', () => {
    it('rebuilds a declarative menu once for several invalidations', async () => {
      // arrange
      let menuBuildCount = 0;
      const ctl = Controller.createNull({ menuOpen: true });
      ctl.app.run({
        onStart: () => {},
        menu: () => {
          menuBuildCount += 1;
          return { id: 'main', items: [item('action', 'Action')] };
        }
      });

      // act
      const results = await Promise.all([
        ctl.menu.invalidate(),
        ctl.menu.invalidate(),
        ctl.menu.invalidate({ focusBehaviour: 'none' })
      ]);

      // assert
      expect(results).toEqual([true, true, true]);
      expect(menuBuildCount).toBe(1);
    });

    it('does not rebuild when closing is requested before an invalidation runs', async () => {
      // arrange
      let menuBuildCount = 0;
      const ctl = Controller.createNull({ menuOpen: true });
      ctl.app.run({
        onStart: () => {},
        menu: () => {
          menuBuildCount += 1;
          return { id: 'main', items: [item('action', 'Action')] };
        }
      });

      // act
      const result = ctl.menu.invalidate();
      ctl.menu.closeMenu();

      // assert
      await expect(result).resolves.toBe(false);
      expect(menuBuildCount).toBe(0);
    });

    it('emits one open event for repeated open requests', async () => {
      // arrange
      const menuOpenChanges: boolean[] = [];
      const ctl = Controller.createNull();
      ctl.app.run({ onStart: () => {} });
      ctl.events.on('menu-open-change', (open) => menuOpenChanges.push(open));

      // act
      ctl.menu.openMenu();
      ctl.menu.openMenu();
      await new Promise((resolve) => setTimeout(resolve));

      // assert
      expect(menuOpenChanges).toEqual([true]);
    });

    it('refreshes declarative rows before the menu opens', async () => {
      // arrange
      let maximized = false;
      const ctl = Controller.createNull({ menuOpen: true });
      ctl.app.run({
        onStart: () => {},
        menu: () => ({
          id: 'frame-actions',
          items: maximized
            ? [item('unmaximize', 'Unmaximize node')]
            : [item('zoom-in', 'Zoom in'), item('fit-view', 'Fit graph in view')]
        })
      });
      await ctl.menu.invalidate();
      ctl.menu.closeMenu();
      await new Promise((resolve) => setTimeout(resolve));
      maximized = true;

      const rowsWhenOpened: string[][] = [];
      ctl.events.on('menu-open-change', (open) => {
        if (!open) return;
        rowsWhenOpened.push(ctl.currentProps.menuItems?.map((menuItem) => menuItem.id) ?? []);
      });

      // act
      ctl.menu.openMenu();
      await new Promise((resolve) => setTimeout(resolve));

      // assert
      expect(rowsWhenOpened).toEqual([['unmaximize']]);
    });

    it('reports open, update, then focus with the refreshed menu item', async () => {
      // arrange
      const lifecycle: string[] = [];
      const ctl = Controller.createNull();
      ctl.app.run({
        menu: () => ({
          id: 'main',
          focusBehaviour: 'first',
          items: [item('new-item', 'New item')]
        }),
        onStart: () => {},
        onMenuOpenChange: ({ open }) => lifecycle.push(open ? 'open' : 'closed'),
        onMenuUpdate: ({ cause, menuItem }) => lifecycle.push(`update:${cause}:${menuItem?.id}`),
        onMenuItemFocus: ({ menuId, menuItem }) => lifecycle.push(`focus:${menuId}:${menuItem?.id}`)
      });

      // act
      ctl.menu.openMenu();
      await new Promise((resolve) => setTimeout(resolve));

      // assert
      expect(lifecycle).toEqual(['open', 'update:open:new-item', 'focus:main:new-item']);
    });

    it('reports a replaced item when the focus index does not change', () => {
      // arrange
      const updates: string[] = [];
      const ctl = Controller.createNull({ menuOpen: true });
      ctl.app.run({
        onStart: () => {
          ctl.menu.setMenu({
            id: 'main',
            focusBehaviour: 'first',
            items: [item('original', 'Original')]
          });
        },
        onMenuUpdate: ({ cause, menuItem }) => updates.push(`${cause}:${menuItem?.id ?? 'none'}`)
      });
      updates.length = 0;

      // act
      ctl.menu.setMenu({
        id: 'main',
        focusBehaviour: 'none',
        items: [item('replacement', 'Replacement')]
      });

      // assert
      expect(ctl.currentProps.menuItemFocus?.[0]).toBe(0);
      expect(updates).toEqual(['set-menu:replacement']);
    });

    it('reports invalidation and input-change causes', async () => {
      // arrange
      const causes: string[] = [];
      const ctl = Controller.createNull({ menuOpen: true });
      ctl.app.run({
        menu: () => ({ id: 'main', items: [item('action', 'Action')] }),
        onStart: () => {},
        onMenuUpdate: ({ cause }) => causes.push(cause)
      });
      await ctl.menu.invalidate();
      causes.length = 0;

      // act
      await ctl.menu.invalidate();
      ctl.events.emit({ type: 'input-change', payload: inputChangePayload });

      // assert
      expect(causes).toEqual(['invalidate', 'input-change']);
    });

    it('focusedMenuItem - the shown row that has focus', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      ctl.app.run({
        menu: () => ({ id: 'main', items: [item('a', 'A'), item('b', 'B')] }),
        onStart: () => {}
      });
      await ctl.menu.invalidate();

      // act
      ctl.menu.focusMenuItemById('b');

      // assert
      expect(ctl.menu.focusedMenuItem?.id).toBe('b');
    });

    it('no filter - typing keeps focus on its row', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      ctl.app.run({
        menu: () => ({
          id: 'main',
          focusBehaviour: 'first',
          items: [item('a', 'A'), item('b', 'B')]
        }),
        onStart: () => {}
      });
      await ctl.menu.invalidate();
      ctl.menu.focusMenuItemById('b');

      // act
      ctl.events.emit({ type: 'input-change', payload: inputChangePayload });

      // assert
      expect(ctl.currentProps.menuItemFocus?.[0]).toBe(1);
    });

    it('emits menu-outro-end after close when there is no view', async () => {
      // arrange
      const outros: undefined[] = [];
      const ctl = Controller.createNull({ menuOpen: true });
      ctl.app.run({ onStart: () => {} });
      ctl.events.on('menu-outro-end', (payload) => outros.push(payload));

      // act
      ctl.menu.closeMenu();
      await new Promise((resolve) => setTimeout(resolve));

      // assert
      expect(outros).toEqual([undefined]);
      expect(ctl.menu.isOutroPending).toBe(false);
    });

    it('emits one close event for repeated close requests', async () => {
      // arrange
      const menuOpenChanges: boolean[] = [];
      const ctl = Controller.createNull({ menuOpen: true });
      ctl.app.run({ onStart: () => {} });
      ctl.events.on('menu-open-change', (open) => menuOpenChanges.push(open));

      // act
      ctl.menu.closeMenu();
      ctl.menu.closeMenu();
      await new Promise((resolve) => setTimeout(resolve));

      // assert
      expect(menuOpenChanges).toEqual([false]);
    });
  });

  describe('focusBehaviour', () => {
    test('(first) filtering / redisplay - keeps menu focus behaviour when filtering redisplays the current menu', () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true, inputValue: 'a' });
      ctl.app.run({ onStart: () => {} });
      ctl.menu.setDefaultFilter(WordFilter.create().filter);
      ctl.menu.setMenu({
        id: 'main',
        focusBehaviour: 'first',
        items: [item('apple', 'Apple'), item('apricot', 'Apricot')]
      });
      ctl.menu.focusMenuItemById('apricot');
      ctl.menu.doMenuAction();

      // act
      ctl.events.emit({ type: 'input-change', payload: inputChangePayload });

      // assert
      expect(ctl.currentProps.menuItems?.map((menuItem) => menuItem.id)).toEqual([
        'apple',
        'apricot'
      ]);
      expect(ctl.currentProps.menuItemFocus).toEqual([0, true]);
    });

    test('(last) filtering / filtered out - uses ambient focus behaviour when the current menu has none', () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true, inputValue: '' });
      ctl.app.run({ onStart: () => {} });
      ctl.menu.setDefaultFilter(WordFilter.create().filter);
      ctl.menu.setFocusBehaviour('last');
      ctl.menu.setMenu({
        id: 'main',
        items: [item('apple', 'Apple'), item('apricot', 'Apricot')]
      });

      // act
      ctl.events.emit({ type: 'input-change', payload: inputChangePayload });

      // assert
      expect(ctl.currentProps.menuItemFocus).toEqual([1, true]);
    });

    test('(first) filtering / pinning - focuses the first filter match instead of a pinned visible item', () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      ctl.app.run({ onStart: () => {} });
      ctl.currentProps.inputValue = 'app';
      ctl.menu.setDefaultFilter(WordFilter.create().filter);
      ctl.menu.setMenu({
        id: 'main',
        focusBehaviour: 'first',
        items: [item('up', '..', false), item('apple', 'Apple'), item('banana', 'Banana')]
      });

      // act
      ctl.events.emit({ type: 'input-change', payload: { ...inputChangePayload, value: 'app' } });

      // assert
      expect(ctl.currentProps.menuItems?.map((menuItem) => menuItem.id)).toEqual(['up', 'apple']);
      expect(ctl.currentProps.menuItemFocus).toEqual([1, true]);
    });

    test('(none) ignored items / leading - moves off a leading ignored item', () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      ctl.app.run({ onStart: () => {} });
      ctl.menu.openMenu();

      // act
      ctl.menu.setMenu({
        id: 'main',
        focusBehaviour: 'none',
        items: [
          { ...item('chat', 'Chat'), ignored: true },
          item('back', 'Back'),
          item('clear', 'Clear')
        ]
      });

      // assert
      expect(ctl.currentProps.menuItemFocus).toEqual([1, true]);
    });

    test('(none) ignored items - keeps focus on a focusable item', () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      ctl.app.run({ onStart: () => {} });
      ctl.menu.openMenu();
      ctl.menu.setMenu({
        id: 'main',
        focusBehaviour: 'none',
        items: [
          { ...item('chat', 'Chat'), ignored: true },
          item('back', 'Back'),
          item('clear', 'Clear')
        ]
      });
      ctl.menu.focusMenuItemById('clear');

      // act
      ctl.menu.setMenu({
        id: 'main',
        focusBehaviour: 'none',
        items: [
          { ...item('chat', 'Chat'), ignored: true },
          item('back', 'Back'),
          item('clear', 'Clear')
        ]
      });

      // assert
      expect(ctl.currentProps.menuItemFocus).toEqual([2, true]);
    });

    // AddEntry-style: filter channel present but disabled; onMenuItemFocus syncs
    // the input from app state. Without the input-change guard, setDisplayed
    // re-runs last-action,first and clears the just-typed character.
    test('filter disabled - typing does not re-run menu focus / clear input', () => {
      // arrange
      let label = '';
      const ctl = Controller.createNull({ menuOpen: true, inputValue: '' });
      ctl.menu.setDefaultFilter(WordFilter.create().filter);
      ctl.app.run({
        settings: { enableFilter: false },
        onMenuItemFocus: ({ menuItem }) => {
          if (menuItem?.id === 'label') {
            ctl.input.setInputValue(label);
          }
        },
        onStart: () => {
          ctl.menu.setMenu({
            id: 'main',
            focusBehaviour: 'last-action,first',
            items: [item('label', 'Label...'), item('other', 'Other')]
          });
        }
      });
      ctl.events.on('input-change', ({ value }) => {
        label = value;
      });

      // act
      ctl.input.setInputValue('a');
      ctl.events.emit({
        type: 'input-change',
        payload: { ...inputChangePayload, value: 'a' }
      });

      // assert
      expect(ctl.input.getInputValue()).toBe('a');
      expect(label).toBe('a');
    });
  });

  describe('click-to-focus', () => {
    it('focuses a filtered result before running its action', () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      let chosenFruit: string | undefined;
      ctl.app.run({ settings: { clearInputAfterAction: false } });
      ctl.menu.setFilter(WordFilter.create().filter);
      void ctl.input.setInputValue('ap');
      ctl.menu.setMenu({
        id: 'fruit',
        items: [
          item('banana', 'Banana'),
          item('apple', 'Apple'),
          stdMenuItem({
            id: 'apricot',
            textContent: 'Apricot',
            action: (ctl) => {
              chosenFruit = ctl.menu.focusedMenuItem?.id;
            }
          })
        ]
      });
      expect(ctl.menu.displayedMenuItemCount).toBe(2);
      expect(ctl.menu.focusedMenuItem?.id).toBe('apple');

      // act
      ctl.simulateMenuItemClick('apricot');

      // assert
      expect(chosenFruit).toBe('apricot');
      expect(ctl.app.getLastMenuActionId('fruit')).toBe('apricot');
    });

    it('lets a static row claim input on focus before its action', () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      const liveEdit = FocusedMenuLiveEdit.create(ctl);
      let label = 'Draft';
      let savedLabel: string | undefined;
      ctl.app.run({});
      const labelRow = liveEdit.bind(
        stdMenuItem({
          id: 'label',
          textContent: 'Label',
          action: (ctl) => {
            savedLabel = ctl.input.getInputValue();
          }
        }),
        {
          value: {
            read: () => label,
            write: (value) => {
              label = value;
            }
          }
        }
      );
      ctl.menu.setMenu({ id: 'settings', items: [item('back', 'Back'), labelRow] });
      expect(ctl.menu.focusedMenuItem?.id).toBe('back');

      // act
      ctl.simulateMenuItemClick('label');

      // assert
      expect(ctl.menu.focusedMenuItem?.id).toBe('label');
      expect(savedLabel).toBe('Draft');
      expect(ctl.input.getInputValue()).toBe('Draft');
      expect(ctl.app.getLastMenuActionId('settings')).toBe('label');
    });

    it('drops the click when focus starts another AppObject with the same rows', () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      let openedFile: string | undefined;
      const menu = {
        id: 'files',
        items: [
          item('first', 'First'),
          stdMenuItem({
            id: 'second',
            textContent: 'Second',
            action: () => {
              openedFile = 'second';
            }
          })
        ]
      };
      const preview = { onStart: () => ctl.menu.setMenu(menu) };
      ctl.app.run({
        onStart: () => ctl.menu.setMenu(menu),
        onMenuItemFocus: ({ cause, menuItem }) => {
          if (cause === 'pointer' && menuItem?.id === 'second') {
            ctl.app.run(preview);
          }
        }
      });

      // act
      ctl.simulateMenuItemClick('second');

      // assert
      expect(ctl.app.isCurrent(preview)).toBe(true);
      expect(openedFile).toBeUndefined();
      expect(ctl.app.getLastMenuActionId('files')).toBeUndefined();
    });

    test.each<{
      change: string;
      onFocus: (ctl: Controller, menu: { id: string; items: MenuItem[] }) => void;
    }>([
      {
        change: 'switches menus with the same rows',
        onFocus: (ctl, menu) => ctl.menu.setMenu({ ...menu, id: 'trash' })
      },
      {
        change: 'replaces the clicked row',
        onFocus: (ctl, menu) =>
          ctl.menu.setMenu({
            ...menu,
            items: [menu.items[0], item('confirm', 'Confirm delete')]
          })
      },
      {
        change: 'disables actions',
        onFocus: (ctl) => ctl.ui.update({ flags: { enableMenuActions: false } })
      }
    ])('drops the click when focus $change', ({ onFocus }) => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      const menu = { id: 'files', items: [item('back', 'Back'), item('delete', 'Delete')] };
      ctl.app.run({
        onStart: () => ctl.menu.setMenu(menu),
        onMenuItemFocus: ({ cause, menuItem }) => {
          if (cause === 'pointer' && menuItem?.id === 'delete') {
            onFocus(ctl, menu);
          }
        }
      });

      // act
      ctl.simulateMenuItemClick('delete');

      // assert
      expect(ctl.app.getLastMenuActionId('files')).toBeUndefined();
    });
  });

  it('uses generative mode instead of the base menu', () => {
    // arrange
    const ctl = Controller.createNull({ menuOpen: true, inputValue: '' });
    ctl.app.run({ onStart: () => {} });
    ctl.menu.setDefaultFilter(WordFilter.create().filter);
    ctl.menu.setMenu({
      id: 'base',
      items: [item('apple', 'Apple'), item('banana', 'Banana')]
    });

    // act
    ctl.menu.setGenerativeAsync(async () => [item('generated', 'Generated')], {
      whenEmpty: () => [item('generated-empty', 'Generated empty')]
    });

    // assert
    expect(ctl.currentProps.menuItems?.map((menuItem) => menuItem.id)).toEqual(['generated-empty']);
  });

  it('keeps focus on the clicked result when an action clears the input', async () => {
    // arrange
    const ctl = Controller.createNull({ menuOpen: true });
    ctl.app.run({ onStart: () => {} });
    ctl.menu.setGenerativeAsync(async () => [item('a', 'A'), item('b', 'B'), item('c', 'C')], {
      debounceMS: 0,
      focusBehaviour: 'last'
    });
    const resultsShown = waitForMenuUpdate(ctl, 'set-menu');
    await ctl.input.typeText('query');
    await resultsShown;
    expect(ctl.menu.focusedMenuItem?.id).toBe('c');

    // act
    const actionRefresh = waitForMenuUpdate(ctl, 'invalidate');
    ctl.simulateMenuItemClick('b');
    await actionRefresh;

    // assert
    expect(ctl.input.getInputValue()).toBe('');
    expect(ctl.menu.focusedMenuItem?.id).toBe('b');
  });

  test.each([
    { nextResults: ['new', 'picked'], expectedFocus: 'picked' },
    { nextResults: ['new', 'other'], expectedFocus: 'new' }
  ])(
    'focuses $expectedFocus in new results $nextResults',
    async ({ nextResults, expectedFocus }) => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      ctl.app.run({ onStart: () => {} });
      ctl.menu.setGenerativeAsync(
        async (query) =>
          (query === 'initial' ? ['first', 'other', 'picked'] : nextResults).map((id) =>
            item(id, id)
          ),
        { debounceMS: 0, focusBehaviour: 'last-action,first' }
      );
      const initialResults = waitForMenuUpdate(ctl, 'set-menu');
      await ctl.input.typeText('initial');
      await initialResults;
      const actionRefresh = waitForMenuUpdate(ctl, 'invalidate');
      ctl.simulateMenuItemClick('picked');
      await actionRefresh;

      // act
      const updatedResults = waitForMenuUpdate(ctl, 'set-menu');
      await ctl.input.typeText('updated');
      await updatedResults;

      // assert
      expect(ctl.currentProps.menuItems?.map((menuItem) => menuItem.id)).toEqual(nextResults);
      expect(ctl.menu.focusedMenuItem?.id).toBe(expectedFocus);
    }
  );

  it('uses filter mode instead of a previous generative listener', () => {
    // arrange
    const ctl = Controller.createNull({ menuOpen: true, inputValue: 'app' });
    ctl.app.run({ onStart: () => {} });
    ctl.menu.setGenerativeAsync(async () => [item('generated', 'Generated')], {
      whenEmpty: () => [item('generated-empty', 'Generated empty')]
    });
    ctl.menu.setFilter(WordFilter.create().filter);
    ctl.input.setInputValue('app');
    ctl.menu.setMenu({
      id: 'base',
      items: [item('apple', 'Apple'), item('banana', 'Banana')]
    });

    // act
    ctl.events.emit({ type: 'input-change', payload: { ...inputChangePayload, value: '' } });

    // assert
    expect(ctl.currentProps.menuItems?.map((menuItem) => menuItem.id)).toEqual(['apple']);
  });

  describe('menu chrome', () => {
    it('writes header/footer onto menuUI from setMenu', () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      ctl.app.run({ onStart: () => {} });

      // act
      ctl.menu.setMenu({
        id: 'main',
        items: [item('a', 'A')],
        header: { id: 'h', type: 'hflex', children: [] },
        footer: { id: 'f', type: 'hflex', children: [] }
      });

      // assert
      expect(ctl.currentProps.menuUI?.header?.id).toBe('h');
      expect(ctl.currentProps.menuUI?.footer?.id).toBe('f');
    });

    it('preserves menu chrome across ui.update layout rebuild', () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      ctl.app.run({
        layout: {
          layout: () => ({
            configure() {},
            get menuUI() {
              return { layoutHeader: { id: 'lh', type: 'hflex' as const, children: [] } };
            }
          }),
          params: { menuTitle: 'T' }
        },
        onStart: () => {}
      });
      ctl.menu.setMenu({
        id: 'main',
        items: [item('a', 'A')],
        footer: { id: 'f', type: 'hflex', children: [] }
      });

      // act
      ctl.ui.update({ params: { menuTitle: 'T2' } });

      // assert
      expect(ctl.currentProps.menuUI?.layoutHeader?.id).toBe('lh');
      expect(ctl.currentProps.menuUI?.footer?.id).toBe('f');
    });

    it('clears menu chrome when setMenu() clears', () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      ctl.app.run({ onStart: () => {} });
      ctl.menu.setMenu({
        id: 'main',
        items: [item('a', 'A')],
        footer: { id: 'f', type: 'hflex', children: [] }
      });

      // act
      ctl.menu.setMenu();

      // assert
      expect(ctl.currentProps.menuUI?.footer).toBeUndefined();
    });
  });

  /**
   * `enableMenuItemFocus: false` turns the synthetic menu focus off. See
   * ENTER_SEMANTICS in `docs/CONCEPTS.md`.
   */
  describe('enableMenuItemFocus', () => {
    const focuslessMenu = () => {
      const ctl = Controller.createNull({ menuOpen: true });
      ctl.app.run({ onStart: () => {}, settings: { enableMenuItemFocus: false } });
      ctl.menu.setMenu({
        id: 'main',
        focusBehaviour: 'first',
        items: [item('a', 'A'), item('b', 'B')]
      });
      return ctl;
    };

    test('off - focus behaviour leaves no focused item', () => {
      // arrange / act
      const ctl = focuslessMenu();

      // assert
      expect(ctl.currentProps.menuItemFocus).toEqual([-1, false]);
    });

    test('off - focusNextMenuItem does nothing', () => {
      // arrange
      const ctl = focuslessMenu();

      // act
      ctl.menu.focusNextMenuItem();

      // assert
      expect(ctl.currentProps.menuItemFocus).toEqual([-1, false]);
    });

    test('off - doMenuAction finds no item', () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      const actioned: string[] = [];
      ctl.app.run({ onStart: () => {}, settings: { enableMenuItemFocus: false } });
      ctl.menu.setMenu({
        id: 'main',
        focusBehaviour: 'first',
        items: [stdMenuItem({ id: 'a', textContent: 'A', action: () => actioned.push('a') })]
      });

      // act
      ctl.menu.doMenuAction();

      // assert
      expect(actioned).toEqual([]);
    });

    test('off - a click still runs the clicked item', () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      const actioned: string[] = [];
      ctl.app.run({ onStart: () => {}, settings: { enableMenuItemFocus: false } });
      ctl.menu.setMenu({
        id: 'main',
        items: [
          stdMenuItem({ id: 'a', textContent: 'A', action: () => actioned.push('a') }),
          stdMenuItem({ id: 'b', textContent: 'B', action: () => actioned.push('b') })
        ]
      });
      const clicked = ctl.currentProps.menuItems![1];

      // act
      ctl.currentProps.onMenuAction?.(new Event('click'), clicked, 1);

      // assert
      expect(actioned).toEqual(['b']);
    });

    test('turned back on - focus returns', () => {
      // arrange
      const ctl = focuslessMenu();

      // act
      ctl.ui.update({ flags: { enableMenuItemFocus: true } });

      // assert
      expect(ctl.currentProps.menuItemFocus).toEqual([0, true]);
    });

    test('on - a textarea does not change the focus', () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      ctl.app.run({ onStart: () => {} });
      ctl.menu.setMenu({
        id: 'main',
        focusBehaviour: 'first',
        items: [item('a', 'A'), item('b', 'B')]
      });
      ctl.menu.focusMenuItemById('b');

      // act
      ctl.ui.setInputUI({ input: { kind: 'textarea', rows: 5 } });

      // assert
      expect(ctl.currentProps.menuItemFocus).toEqual([1, true]);
    });
  });

  describe('focused row disabled by a Pull', () => {
    function onlyRow() {
      const ctl = Controller.createNull({ menuOpen: true });
      const actioned: string[] = [];
      const disabled = cell(false);
      ctl.app.run({ onStart: () => {} });
      ctl.menu.setMenu({
        id: 'main',
        focusBehaviour: 'first',
        items: [
          stdMenuItem({
            id: 'a',
            textContent: 'A',
            attr: { disabled },
            action: () => actioned.push('a')
          })
        ]
      });
      return { ctl, actioned, disabled };
    }

    test('doMenuAction does not run it', () => {
      // arrange
      const { ctl, actioned, disabled } = onlyRow();
      disabled.set(true);

      // act
      const ran = ctl.menu.doMenuAction();

      // assert
      expect(ran).toBe(false);
      expect(actioned).toEqual([]);
    });

    test('no other row - focus is cleared', () => {
      // arrange
      const { ctl, actioned, disabled } = onlyRow();
      disabled.set(true);

      // act
      ctl.menu._leaveUnfocusableRow();
      ctl.menu.doMenuAction();

      // assert
      expect(ctl.currentProps.menuItemFocus).toEqual([-1, false]);
      expect(actioned).toEqual([]);
    });
  });

  describe('openMenu with focusId', () => {
    test('focusId - focuses the matching item instead of the default first item', async () => {
      // arrange
      const ctl = Controller.createNull();
      ctl.app.run({
        menu: () => ({
          id: 'main',
          focusBehaviour: 'first',
          items: [item('a', 'A'), item('b', 'B'), item('c', 'C')]
        }),
        onStart: () => {}
      });
      const opened = waitForMenuUpdate(ctl, 'open');

      // act
      ctl.menu.openMenu({ focusId: 'c' });
      await opened;

      // assert
      expect(ctl.menu.focusedMenuItem?.id).toBe('c');
    });

    test('focusId missing - falls back to default focus without throwing', async () => {
      // arrange
      const ctl = Controller.createNull();
      ctl.app.run({
        menu: () => ({
          id: 'main',
          focusBehaviour: 'first',
          items: [item('a', 'A'), item('b', 'B')]
        }),
        onStart: () => {}
      });
      const opened = waitForMenuUpdate(ctl, 'open');

      // act
      ctl.menu.openMenu({ focusId: 'missing' });
      await opened;

      // assert
      expect(ctl.menu.focusedMenuItem?.id).toBe('a');
    });

    test('focusId when already open - moves focus to that item', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      ctl.app.run({
        menu: () => ({
          id: 'main',
          focusBehaviour: 'first',
          items: [item('a', 'A'), item('b', 'B'), item('c', 'C')]
        }),
        onStart: () => {}
      });
      await ctl.menu.invalidate();

      // act
      ctl.menu.openMenu({ focusId: 'b' });

      // assert
      expect(ctl.menu.focusedMenuItem?.id).toBe('b');
    });

    test('rapid openMenu then openMenu with focusId while pending - focusId wins', async () => {
      // arrange
      const ctl = Controller.createNull();
      ctl.app.run({
        menu: () => ({
          id: 'main',
          focusBehaviour: 'first',
          items: [item('a', 'A'), item('b', 'B'), item('c', 'C')]
        }),
        onStart: () => {}
      });
      const opened = waitForMenuUpdate(ctl, 'open');

      // act
      ctl.menu.openMenu();
      ctl.menu.openMenu({ focusId: 'c' });
      await opened;

      // assert
      expect(ctl.menu.focusedMenuItem?.id).toBe('c');
    });

    test('set-menu-items carries requested focusId item on open', async () => {
      // arrange
      let openUpdate: { menuItem: MenuItem | undefined; cause: MenuUpdateCause } | undefined;
      const ctl = Controller.createNull();
      ctl.app.run({
        menu: () => ({
          id: 'main',
          focusBehaviour: 'first',
          items: [item('a', 'A'), item('b', 'B'), item('c', 'C')]
        }),
        onStart: () => {},
        onMenuUpdate: ({ menuItem, cause }) => {
          if (cause === 'open') openUpdate = { menuItem, cause };
        }
      });
      const opened = waitForMenuUpdate(ctl, 'open');

      // act
      ctl.menu.openMenu({ focusId: 'c' });
      await opened;

      // assert
      expect(openUpdate?.menuItem?.id).toBe('c');
      expect(openUpdate?.cause).toBe('open');
    });

    test('focusId for ignored row - not focused, falls back to default', async () => {
      // arrange
      const ctl = Controller.createNull();
      ctl.app.run({
        menu: () => ({
          id: 'main',
          focusBehaviour: 'first',
          items: [{ ...item('header', 'Header'), ignored: true }, item('a', 'A'), item('b', 'B')]
        }),
        onStart: () => {}
      });
      const opened = waitForMenuUpdate(ctl, 'open');

      // act
      ctl.menu.openMenu({ focusId: 'header' });
      await opened;

      // assert
      expect(ctl.menu.focusedMenuItem?.id).toBe('a');
    });

    test('disableOpenClose - openMenu with focusId does not move focus', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: true });
      ctl.app.run({
        menu: () => ({
          id: 'main',
          focusBehaviour: 'first',
          items: [item('a', 'A'), item('b', 'B')]
        }),
        onStart: () => {}
      });
      await ctl.menu.invalidate();
      ctl.ui.update({ flags: { enableMenuOpenClose: false } });

      // act
      ctl.menu.openMenu({ focusId: 'b' });

      // assert
      expect(ctl.menu.focusedMenuItem?.id).toBe('a');
    });
  });

  describe('pointerenter after keyboard focus', () => {
    function menuWithThreeItems() {
      const ctl = Controller.createNull({ menuOpen: true });
      ctl.app.run({ onStart: () => {} });
      ctl.menu.setMenu({
        id: 'main',
        focusBehaviour: 'first',
        items: [item('a', 'A'), item('b', 'B'), item('c', 'C')]
      });
      return ctl;
    }

    function pointerMove(ctl: Controller, x: number, y: number) {
      ctl.currentProps.onPointerMove?.(new PointerEvent('pointermove', { clientX: x, clientY: y }));
    }

    function pointerEnter(ctl: Controller, index: number, x: number, y: number) {
      const menuItem = ctl.currentProps.menuItems![index];
      ctl.currentProps.onMenuItemEnter?.(
        new PointerEvent('pointerenter', { clientX: x, clientY: y }),
        menuItem,
        index
      );
    }

    test('ignores pointerenter at the same coordinates after keyboard next', () => {
      // arrange
      const ctl = menuWithThreeItems();
      pointerMove(ctl, 40, 80);
      pointerEnter(ctl, 0, 40, 80);
      ctl.menu.focusNextMenuItem();

      // act
      pointerEnter(ctl, 2, 40, 80);

      // assert
      expect(ctl.currentProps.menuItemFocus).toEqual([1, true]);
    });

    test('applies pointerenter after the pointer moves', () => {
      // arrange
      const ctl = menuWithThreeItems();
      pointerMove(ctl, 40, 80);
      pointerEnter(ctl, 0, 40, 80);
      ctl.menu.focusNextMenuItem();

      // act
      pointerMove(ctl, 40, 120);
      pointerEnter(ctl, 2, 40, 120);

      // assert
      expect(ctl.currentProps.menuItemFocus).toEqual([2, false]);
    });
  });

  describe('openMenu input sync', () => {
    test('openMenu: input cleared in menu-open-change - refilters with cleared input', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: false });
      ctl.menu.setDefaultFilter(WordFilter.create().filter);
      ctl.app.run({
        menu: () => ({
          id: 'main',
          focusBehaviour: 'first',
          items: [item('wrap', 'Wrap selection'), item('stop', 'Stop editing')]
        })
      });
      void ctl.input.setInputValue('cursor text');
      ctl.events.on('menu-open-change', (open) => {
        if (open) void ctl.input.setInputValue('');
      });

      // act
      const opened = waitForMenuUpdate(ctl, 'open');
      ctl.menu.openMenu();
      await opened;

      // assert
      expect(ctl.currentProps.menuItems?.map((i) => i.id)).toEqual(['wrap', 'stop']);
      expect(ctl.menu.focusedMenuItem?.id).toBe('wrap');
    });

    test('openMenu: input cleared in menu-open-change with focusId - focuses requested item', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: false });
      ctl.menu.setDefaultFilter(WordFilter.create().filter);
      ctl.app.run({
        menu: () => ({
          id: 'main',
          focusBehaviour: 'first',
          items: [item('wrap', 'Wrap selection'), item('stop', 'Stop editing')]
        })
      });
      void ctl.input.setInputValue('cursor text');
      ctl.events.on('menu-open-change', (open) => {
        if (open) void ctl.input.setInputValue('');
      });

      // act
      const opened = waitForMenuUpdate(ctl, 'open');
      ctl.menu.openMenu({ focusId: 'stop' });
      await opened;

      // assert
      expect(ctl.currentProps.menuItems?.map((i) => i.id)).toEqual(['wrap', 'stop']);
      expect(ctl.menu.focusedMenuItem?.id).toBe('stop');
    });

    test('openMenu: input narrowed to zero matches in menu-open-change - no stale focus event', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: false });
      ctl.menu.setDefaultFilter(WordFilter.create().filter);
      ctl.app.run({
        menu: () => ({
          id: 'main',
          focusBehaviour: 'first',
          items: [item('wrap', 'Wrap selection'), item('stop', 'Stop editing')]
        })
      });
      const focused: Array<string | undefined> = [];
      ctl.events.on('menu-item-focus', ({ menuItem }) => focused.push(menuItem?.id));
      ctl.events.on('menu-open-change', (open) => {
        if (open) void ctl.input.setInputValue('zzzz');
      });

      // act
      const opened = waitForMenuUpdate(ctl, 'open');
      ctl.menu.openMenu();
      await opened;

      // assert
      expect(ctl.currentProps.menuItems).toEqual([]);
      expect(ctl.menu.focusedMenuItem).toBeUndefined();
      expect(focused).toEqual([]);
    });

    test('openMenu: listener clears input and focuses an item - preserves listener focus', async () => {
      // arrange
      const ctl = Controller.createNull({ menuOpen: false });
      ctl.menu.setDefaultFilter(WordFilter.create().filter);
      ctl.app.run({
        menu: () => ({
          id: 'main',
          focusBehaviour: 'first',
          items: [item('wrap', 'Wrap selection'), item('stop', 'Stop editing')]
        })
      });
      void ctl.input.setInputValue('stop');
      const focused: Array<{ id: string | undefined; index: number }> = [];
      ctl.events.on('menu-item-focus', ({ menuItem, index }) =>
        focused.push({ id: menuItem?.id, index })
      );
      ctl.events.on('menu-open-change', (open) => {
        if (open) {
          void ctl.input.setInputValue('');
          ctl.menu.openMenu({ focusId: 'stop' });
        }
      });

      // act
      const opened = waitForMenuUpdate(ctl, 'open');
      ctl.menu.openMenu();
      await opened;

      // assert
      expect(ctl.currentProps.menuItems?.map((i) => i.id)).toEqual(['wrap', 'stop']);
      expect(ctl.menu.focusedMenuItem?.id).toBe('stop');
      expect(focused).toEqual([{ id: 'stop', index: 1 }]);
    });
  });
});
