import { err, ok, type Result } from 'neverthrow';
import { afterEach, describe, expect, test } from 'vitest';
import { Controller } from '../../../../controllers/controller.js';
import { menuItem } from '../../../../lib/builder.js';
import { cell } from '../../../../lib/pull.js';
import { inputFocusSettled } from '../../../test/index.js';
import type { ResolvedView, ViewError } from '../../view/ResolvedView.js';
import {
  createPages,
  renderView,
  type PageEvent,
  type PageView
} from '../../view/__tests__/pages.js';
import { Refresher } from '../Refresher.js';
import { component, layoutOf, menuOf, readError, viewOf, type SaveEvent } from './views.js';

const cleanups: (() => void)[] = [];

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
});

/** A controller with a current AppObject, which owns the layout params. */
function runController() {
  const ctl = Controller.createNull({ menuOpen: true });
  cleanups.push(() => ctl._destroy());
  ctl.app.run({ layout: { layout: component, params: {} } });
  return ctl;
}

/** A refresher on a null controller. A test changes `state` to change the machine. */
function setUp(view: ResolvedView<SaveEvent> = viewOf()) {
  const ctl = runController();
  const state = {
    view: ok(view) as Result<ResolvedView<SaveEvent>, ViewError>,
    snapshot: 'first',
    canSave: false,
    saved: 0
  };
  const refresher = new Refresher<SaveEvent>(ctl, {
    getSnapshot: () => state.snapshot,
    resolve: () => ({ snapshot: state.snapshot, view: state.view }),
    can: () => state.canSave,
    accept() {
      if (state.canSave) state.saved += 1;
      return state.canSave;
    }
  });
  /** The refreshes that the refresher asked for. */
  const scheduled: ('full' | 'values')[] = [];
  const schedule = {
    full: () => void scheduled.push('full'),
    values: () => void scheduled.push('values')
  };
  return { ctl, state, refresher, scheduled, schedule };
}

function focusedRow(ctl: Controller) {
  return ctl.menu.focusedMenuItem?.id;
}

describe('refresh', () => {
  test('resolves, plans and executes', () => {
    // arrange
    const ctl = runController();
    const pages = createPages<PageView>({
      layout: 'plain',
      slots: { heading: { $from: 'pageText' } },
      placeholder: { $from: 'labelText' },
      inputValue: 'text',
      settings: { enableFilter: false },
      menu: {
        id: 'pages',
        focusItem: 'second',
        items: [
          { id: 'first', params: { text: 'First' } },
          { id: 'second', params: { text: 'Second' } }
        ]
      }
    });
    const refresher = new Refresher<PageEvent>(ctl, {
      getSnapshot: () => pages.snapshot,
      resolve: () => ({ snapshot: pages.snapshot, view: renderView(pages) }),
      can: () => false,
      accept: () => false
    });

    // act
    refresher.refresh();

    // assert
    expect(ctl.app.layoutParams).toEqual({ menuTitle: 'Page 1' });
    expect(ctl.menu.enableFilter).toBe(false);
    expect(ctl.input.getPlaceholder()).toBe('Label');
    expect(ctl.input.getInputValue()).toBe('text');
    expect(ctl.menu.baseMenuItems.map(({ id }) => id)).toEqual(['first', 'second']);
    expect(focusedRow(ctl)).toBe('second');
    expect(refresher.menu.id).toBe('pages');
  });

  test('actions and Send reach the machine', () => {
    // arrange
    const { ctl, state, refresher } = setUp(
      viewOf({
        inputSend: { send: { type: 'SAVE' } },
        actions: { SAVE: { send: { type: 'SAVE' } }, NEWLINE: {} }
      })
    );
    refresher.refresh();
    const send = ctl.app.layoutParams?.inputSend;
    const declined = refresher.actions.SAVE.action(ctl);
    const enabledBefore = send?.enabled?.();
    state.canSave = true;

    // act
    const accepted = refresher.actions.SAVE.action(ctl);
    const noSend = refresher.actions.NEWLINE.action(ctl);
    send?.run();

    // assert
    expect([declined, accepted, noSend]).toEqual([false, true, false]);
    expect([enabledBefore, send?.enabled?.()]).toEqual([false, true]);
    expect(state.saved).toBe(2);
  });

  test('write order', async () => {
    // arrange
    const seen: unknown[] = [];
    const look = (at: string) =>
      seen.push({
        at,
        published: refresher.menu.id,
        filter: ctl.menu.enableFilter,
        title: ctl.app.layoutParams?.menuTitle,
        placeholder: ctl.input.getPlaceholder(),
        text: ctl.input.getInputValue(),
        rows: ctl.menu.baseMenuItems.length
      });
    const focused: unknown[] = [];
    const lookAtFocus = (at: string) =>
      focused.push({ at, rows: ctl.menu.baseMenuItems.map(({ id }) => id) });
    const { ctl, refresher } = setUp(
      viewOf({
        layout: {
          ...layoutOf('Title 1'),
          create: () => {
            look('create');
            return component();
          }
        },
        settings: { enableFilter: false },
        placeholder: 'Type...',
        inputValue: 'text',
        inputFocus: 'focused',
        focusItem: 'b'
      })
    );
    // The pending refresh of `app.run` focuses with another cause, after the writes.
    ctl.events.on('menu-item-focus', ({ menuItem, cause }) => {
      if (cause === 'programmatic') lookAtFocus(`row ${menuItem?.id}`);
    });
    ctl.events.on('input-focus-settled', ({ move }) => lookAtFocus(`input ${move}`));
    const inputSettled = inputFocusSettled(ctl, { move: 'focus', ran: true });
    ctl.events.on('set-layout-ui', () => look('params'));
    ctl.events.on('set-menu-items', () => look('menu'));

    // act
    refresher.refresh();
    const writes = [...seen];
    await inputSettled;

    // assert
    const rows = ['a', 'b'];
    // `setMenu` runs the menu's focus rule (row `a`) before `focusItem`.
    expect(focused).toEqual([
      { at: 'row a', rows },
      { at: 'row b', rows },
      { at: 'input focus', rows }
    ]);
    const before = { published: 'menu', placeholder: '', text: '', rows: 0 };
    expect(writes).toEqual([
      { ...before, at: 'create', filter: true, title: undefined },
      { ...before, at: 'params', filter: false, title: 'Title 1' },
      {
        at: 'menu',
        published: 'menu',
        filter: false,
        title: 'Title 1',
        placeholder: 'Type...',
        text: 'text',
        rows: 2
      }
    ]);
  });

  test('same rows keep the menu focus', () => {
    // arrange
    const { ctl, refresher } = setUp(viewOf({ focusItem: 'a' }));
    refresher.refresh();
    ctl.menu.focusMenuItemById('b');

    // act
    refresher.refresh();

    // assert
    expect(focusedRow(ctl)).toBe('b');
  });

  test('forgetFocus focuses the row again', () => {
    // arrange
    const { ctl, refresher } = setUp(viewOf({ focusItem: 'a' }));
    refresher.refresh();
    ctl.menu.focusMenuItemById('b');
    refresher.forgetFocus();

    // act
    refresher.refresh();

    // assert
    expect(focusedRow(ctl)).toBe('a');
  });

  test('forget sets the rows again and keeps the layout', () => {
    // arrange
    const { ctl, refresher } = setUp();
    refresher.refresh();
    const layout = ctl.ui.getLayout();
    ctl.menu.setMenu();
    refresher.forget();

    // act
    refresher.refresh();

    // assert
    expect(ctl.menu.baseMenuItems).toHaveLength(2);
    expect(ctl.ui.getLayout()).toBe(layout);
  });

  test('a forget during the writes is overwritten', () => {
    // arrange
    const { ctl, refresher } = setUp();
    const stop = ctl.events.on('set-layout-ui', () => refresher.forget());
    refresher.refresh();
    stop();
    ctl.menu.setMenu();

    // act
    refresher.refresh();

    // assert
    expect(ctl.menu.baseMenuItems).toHaveLength(0);
  });

  test('a focus reset during the writes stays', () => {
    // arrange
    const { ctl, refresher } = setUp(viewOf({ focusItem: 'a' }));
    refresher.refresh();
    ctl.menu.focusMenuItemById('b');
    const stop = ctl.events.on('set-layout-ui', () => refresher.forgetFocus());
    refresher.refresh();
    stop();

    // act
    refresher.refresh();

    // assert
    expect(focusedRow(ctl)).toBe('a');
  });

  test('a layout factory changes the Send gate', () => {
    // arrange
    const layout = layoutOf('Title 1');
    const { ctl, state, refresher, schedule } = setUp(
      viewOf({
        layout: {
          ...layout,
          create: () => {
            state.canSave = true;
            return component();
          }
        },
        // The same layout values, so only the gate can cause a redraw.
        readValues: () => ok({ layout }),
        inputSend: { send: { type: 'SAVE' } }
      })
    );
    refresher.refresh();
    const redraws: unknown[] = [];
    ctl.events.on('set-layout-ui', () =>
      redraws.push(ctl.app.layoutParams?.inputSend?.enabled?.())
    );
    state.canSave = false;
    refresher.requestFor(cell(''), schedule);

    // act
    refresher.refreshValues(schedule.full);

    // assert
    expect(redraws).toEqual([false]);
  });

  test('error keeps the view, then a source change asks for a full refresh', () => {
    // arrange
    const { ctl, state, refresher, scheduled, schedule } = setUp(viewOf({ focusItem: 'a' }));
    refresher.refresh();
    const { menu, actions } = refresher;
    const layout = ctl.ui.getLayout();
    ctl.menu.focusMenuItemById('b');
    const shown = state.view;
    state.view = err(readError);

    // act
    refresher.refresh();
    refresher.requestFor(cell(''), schedule);
    const notified = JSON.stringify(ctl.currentProps.injectUI);
    const afterError = { menu: refresher.menu, actions: refresher.actions };
    state.view = shown;
    refresher.refresh();

    // assert
    expect(notified).toContain(readError);
    expect(afterError.menu).toBe(menu);
    expect(afterError.actions).toBe(actions);
    expect(scheduled).toEqual(['full']);
    expect(ctl.ui.getLayout()).toBe(layout);
    expect(focusedRow(ctl)).toBe('b');
  });
});

describe('requestFor', () => {
  test('no view shown', () => {
    // arrange
    const { refresher, scheduled, schedule } = setUp();

    // act
    refresher.requestFor(cell(''), schedule);

    // assert
    expect(scheduled).toEqual(['full']);
  });

  test('menu source', () => {
    // arrange
    const source = cell('');
    const { refresher, scheduled, schedule } = setUp(viewOf({ menuReadables: new Set([source]) }));
    refresher.refresh();

    // act
    refresher.requestFor(source, schedule);

    // assert
    expect(scheduled).toEqual(['full']);
  });

  test('other source', () => {
    // arrange
    const { refresher, scheduled, schedule } = setUp();
    refresher.refresh();

    // act
    refresher.requestFor(cell(''), schedule);

    // assert
    expect(scheduled).toEqual(['values']);
  });

  test('other source while a full refresh is pending', () => {
    // arrange
    const { refresher, scheduled, schedule } = setUp();
    refresher.refresh();
    refresher.requestFull(schedule.full);

    // act
    refresher.requestFor(cell(''), schedule);

    // assert
    expect(scheduled).toEqual(['full']);
  });
});

describe('requestAfterRowCommand', () => {
  test.each<[string, ResolvedView['settings'], 'full' | 'values']>([
    ['clears the input by default', {}, 'full'],
    ['clears the input', { clearInputAfterAction: true }, 'full'],
    ['keeps the input', { clearInputAfterAction: false }, 'values']
  ])('%s', (_, settings, expected) => {
    // arrange
    const { refresher, scheduled, schedule } = setUp(viewOf({ settings }));
    refresher.refresh();

    // act
    refresher.requestAfterRowCommand(schedule);

    // assert
    expect(scheduled).toEqual([expected]);
  });
});

describe('requestAfterCommand', () => {
  test('clears the input by default', () => {
    // arrange
    const { refresher, scheduled, schedule } = setUp();
    refresher.refresh();

    // act
    refresher.requestAfterCommand(schedule);

    // assert
    expect(scheduled).toEqual(['values']);
  });

  test('keeps the input, no source change', () => {
    // arrange
    const settings = { clearInputAfterAction: false };
    const { ctl, refresher, schedule } = setUp(viewOf({ settings, focusItem: 'a' }));
    refresher.refresh();
    ctl.menu.focusMenuItemById('b');
    refresher.requestAfterCommand(schedule);

    // act
    refresher.refreshValues(schedule.full);

    // assert
    expect(focusedRow(ctl)).toBe('a');
  });
});

describe('refreshValues', () => {
  /** Show `Title 1`, then request an update to `Title 2` and the text `new`. */
  function setUpUpdate() {
    const view = viewOf({
      focusItem: 'a',
      inputValue: 'old',
      readValues: () => ok({ layout: layoutOf('Title 2'), inputValue: 'new' })
    });
    const setup = setUp(view);
    setup.refresher.refresh();
    setup.refresher.requestFor(cell(''), setup.schedule);
    setup.scheduled.length = 0;
    return setup;
  }

  test('pending', () => {
    // arrange
    const { ctl, refresher, scheduled, schedule } = setUpUpdate();

    // act
    refresher.refreshValues(schedule.full);

    // assert
    expect(ctl.app.layoutParams).toEqual({ menuTitle: 'Title 2' });
    expect(ctl.input.getInputValue()).toBe('new');
    expect(scheduled).toEqual([]);
  });

  test.each<[string, (refresher: Refresher<SaveEvent>) => void]>([
    ['superseded by a full request', (refresher) => refresher.requestFull(() => {})],
    ['superseded by a full refresh', (refresher) => refresher.refresh()],
    ['cleared', (refresher) => refresher.clearPending()],
    ['forgotten', (refresher) => refresher.forget()]
  ])('%s', (_, supersede) => {
    // arrange
    const { ctl, refresher, scheduled, schedule } = setUpUpdate();
    supersede(refresher);

    // act
    refresher.refreshValues(schedule.full);

    // assert
    expect(ctl.app.layoutParams).toEqual({ menuTitle: 'Title 1' });
    expect(scheduled).toEqual([]);
  });

  test('new snapshot', () => {
    // arrange
    const { ctl, state, refresher, scheduled, schedule } = setUpUpdate();
    state.snapshot = 'second';

    // act
    refresher.refreshValues(schedule.full);
    refresher.requestFor(cell(''), schedule);

    // assert
    expect(ctl.app.layoutParams).toEqual({ menuTitle: 'Title 1' });
    expect(scheduled).toEqual(['full']);
  });

  test('unchanged text keeps the draft', async () => {
    // arrange
    let title = 'Title 2';
    const { ctl, refresher, schedule } = setUp(
      viewOf({
        inputValue: 'old',
        readValues: () => ok({ layout: layoutOf(title), inputValue: 'new' })
      })
    );
    refresher.refresh();
    refresher.requestFor(cell(''), schedule);
    refresher.refreshValues(schedule.full);
    await ctl.input.typeText(' draft');
    const draft = ctl.input.getInputValue();
    title = 'Title 3';
    refresher.requestFor(cell(''), schedule);

    // act
    refresher.refreshValues(schedule.full);

    // assert
    expect(draft).toContain('draft');
    expect(ctl.app.layoutParams).toEqual({ menuTitle: 'Title 3' });
    expect(ctl.input.getInputValue()).toBe(draft);
  });

  test('unchanged values are not written', () => {
    // arrange
    const layout = layoutOf('Title 1');
    const placeholder = 'Type...';
    const { ctl, refresher, schedule } = setUp(
      viewOf({
        layout,
        placeholder,
        inputValue: 'old',
        readValues: () => ok({ layout, placeholder, inputValue: 'new' })
      })
    );
    refresher.refresh();
    ctl.ui.update({ params: { menuTitle: 'Title 9' } });
    ctl.input.setPlaceholder('Placeholder 9');
    refresher.requestFor(cell(''), schedule);

    // act
    refresher.refreshValues(schedule.full);

    // assert
    expect(ctl.input.getInputValue()).toBe('new');
    expect(ctl.app.layoutParams).toEqual({ menuTitle: 'Title 9' });
    expect(ctl.input.getPlaceholder()).toBe('Placeholder 9');
  });

  test('Send gate', () => {
    // arrange
    const { ctl, state, refresher, schedule } = setUp(
      viewOf({ inputSend: { send: { type: 'SAVE' } } })
    );
    refresher.refresh();
    const redraws: unknown[] = [];
    ctl.events.on('set-layout-ui', () =>
      redraws.push(ctl.app.layoutParams?.inputSend?.enabled?.())
    );
    state.canSave = true;
    refresher.requestFor(cell(''), schedule);

    // act
    refresher.refreshValues(schedule.full);

    // assert
    expect(redraws).toEqual([true]);
  });

  test('Back gate', () => {
    // arrange
    const { ctl, refresher, schedule } = setUp();
    refresher.refresh();
    const redraws: boolean[] = [];
    ctl.events.on('set-layout-ui', () => redraws.push(ctl.app.canGoBack()));
    ctl.app.setOnRootExit(() => {});
    refresher.requestFor(cell(''), schedule);

    // act
    refresher.refreshValues(schedule.full);

    // assert
    expect(redraws).toEqual([true]);
  });

  test('a focus reset during the writes stays', () => {
    // arrange
    const { ctl, refresher, schedule } = setUpUpdate();
    ctl.menu.focusMenuItemById('b');
    const stop = ctl.events.on('set-layout-ui', () => refresher.forgetFocus());
    refresher.refreshValues(schedule.full);
    stop();

    // act
    refresher.refresh();

    // assert
    expect(focusedRow(ctl)).toBe('a');
  });

  test('forgetFocus focuses the row again', () => {
    // arrange
    const { ctl, refresher, schedule } = setUpUpdate();
    ctl.menu.focusMenuItemById('b');
    refresher.forgetFocus();

    // act
    refresher.refreshValues(schedule.full);

    // assert
    expect(focusedRow(ctl)).toBe('a');
  });

  test('keeps the menu focus', () => {
    // arrange
    const { ctl, refresher, schedule } = setUpUpdate();
    ctl.menu.focusMenuItemById('b');

    // act
    refresher.refreshValues(schedule.full);

    // assert
    expect(focusedRow(ctl)).toBe('b');
  });

  test('focused row disabled', () => {
    // arrange
    const disabled = cell(false);
    const items = [menuItem({ id: 'a' }), menuItem({ id: 'b', attr: { disabled } })];
    const { ctl, refresher, schedule } = setUp(viewOf({ menu: { id: 'menu', items } }));
    refresher.refresh();
    ctl.menu.focusMenuItemById('b');
    disabled.set(true);
    refresher.requestFor(disabled, schedule);

    // act
    refresher.refreshValues(schedule.full);

    // assert
    expect(focusedRow(ctl)).toBe('a');
  });

  test('error keeps the view for the next update', () => {
    // arrange
    let broken = true;
    const { ctl, refresher, scheduled, schedule } = setUp(
      viewOf({ readValues: () => (broken ? err(readError) : ok({ layout: layoutOf('Title 2') })) })
    );
    refresher.refresh();
    refresher.requestFor(cell(''), schedule);

    // act
    refresher.refreshValues(schedule.full);
    const notified = JSON.stringify(ctl.currentProps.injectUI);
    const afterError = ctl.app.layoutParams;
    broken = false;
    refresher.requestFor(cell(''), schedule);
    refresher.refreshValues(schedule.full);

    // assert
    expect(notified).toContain(readError);
    expect(afterError).toEqual({ menuTitle: 'Title 1' });
    expect(scheduled).toEqual(['values', 'values']);
    expect(ctl.app.layoutParams).toEqual({ menuTitle: 'Title 2' });
  });
});

test('menu and actions are empty before the first refresh', () => {
  // act
  const { refresher } = setUp(viewOf({ menu: menuOf('menu', 'a') }));

  // assert
  expect(refresher.menu).toEqual({ id: '', items: [] });
  expect(refresher.actions).toEqual({});
});
