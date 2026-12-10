import { afterEach, expect, test } from 'vitest';
import { Controller } from '../../../controllers/controller.js';
import { cell } from '../../../lib/pull.js';
import type { AppActions } from '../../../types.js';
import { waitForState } from '../../test/index.js';
import { StandardLayout } from '../../ui/layout/StandardLayout.js';
import { appObjectActor } from '../appObjectActor.js';
import type { ReadableSource } from '../model/Readable.js';
import type { RowParams } from '../model/RowBuilder.js';
import type { ViewDef } from '../model/ViewDef.js';
import type { LayoutSlots } from '../model/ViewLayout.js';
import type { OneputEvent } from '../oneputEvents.js';
import { standardLayout } from '../standardLayout.js';
import { standardRow } from '../standardRow.js';
import { icons, menuShows } from './notesApp.js';

type Event = { type: 'STATIC' } | { type: 'ENTER_CHILD' };
type Sources = { dynamicActions: AppActions };
const layouts = { standard: standardLayout(icons) };
const builders = { default: standardRow };
type TestView = ViewDef<
  Sources,
  never,
  Event,
  RowParams<typeof builders>,
  LayoutSlots<typeof layouts>
>;

const controllers: Controller[] = [];

afterEach(() => {
  for (const ctl of controllers) ctl._destroy();
  controllers.length = 0;
});

async function start(initialActions: AppActions, { menuOpen = true } = {}) {
  const ctl = Controller.createNull({ menuOpen });
  controllers.push(ctl);
  ctl.app.run({
    layout: {
      layout: (c: Controller, params: object) => StandardLayout.create(c, params, icons),
      params: {}
    }
  });
  const actionsCell = cell<AppActions>(initialActions);
  const dynamicActions: ReadableSource<AppActions> = {
    get: () => actionsCell.get(),
    subscribe: (onChange) => actionsCell.subscribe(onChange)
  };
  const received: Array<OneputEvent | Event> = [];
  let inChild = false;

  const rootView: TestView = {
    layout: 'standard',
    menu: { id: 'doc', items: [{ id: 'row', params: { text: 'Row' } }] },
    actions: { $from: 'dynamicActions' }
  };
  const childView: TestView = {
    actions: {
      DYNAMIC_A: {
        send: { type: 'STATIC' },
        binding: { bindings: ['a'], description: 'Static override' }
      }
    }
  };

  const snapshotOf = () => ({
    machine: { getStateNodeById: (id: string) => ({ path: id === 'root' ? [] : ['root'] }) },
    getMeta: () => ({
      root: { view: rootView },
      ...(inChild && { child: { view: childView } })
    }),
    can: (event: OneputEvent | Event) => event.type === 'STATIC' || event.type === 'ENTER_CHILD'
  });

  const listeners = new Set<() => void>();
  let snapshot = snapshotOf();
  const notify = () => {
    snapshot = snapshotOf();
    for (const listener of listeners) listener();
  };

  const actor = {
    start() {},
    stop() {},
    getSnapshot: () => snapshot,
    subscribe(onChange: () => void) {
      listeners.add(onChange);
      return { unsubscribe: () => listeners.delete(onChange) };
    },
    send(event: OneputEvent | Event) {
      received.push(event);
      if (event.type === 'ENTER_CHILD') {
        inChild = true;
        notify();
      }
    }
  };

  const shown = menuOpen
    ? menuShows(ctl, 'Row')
    : waitForState(ctl, 'set-layout-ui', {
        name: 'layout mounted',
        reached: () => ctl.currentProps.menuUI !== undefined,
        seen: () => String(ctl.currentProps.menuUI)
      });
  ctl.app.run(
    appObjectActor(ctl, actor, { slot: { dynamicActions }, menuItem: builders }, layouts)
  );
  await shown;
  return { ctl, actionsCell, received, actor };
}

test('MENU_OPEN_CHANGED is sent when the menu opens and closes', async () => {
  // arrange
  const { ctl, received } = await start({}, { menuOpen: false });

  // act
  await ctl.simulateOpenMenu();
  const closed = waitForState(ctl, 'menu-open-change', {
    name: 'menu closed',
    reached: () => !ctl.menu.isMenuOpen,
    seen: () => String(ctl.menu.isMenuOpen)
  });
  ctl.menu.closeMenu();
  await closed;

  // assert
  const openEvents = received.filter(
    (e): e is Extract<OneputEvent, { type: 'MENU_OPEN_CHANGED' }> => e.type === 'MENU_OPEN_CHANGED'
  );
  expect(openEvents).toEqual([
    { type: 'MENU_OPEN_CHANGED', open: true },
    { type: 'MENU_OPEN_CHANGED', open: false }
  ]);
});

test('actions: { $from } binds dynamic AppActions and updates when the readable source changes', async () => {
  // arrange
  const calls: string[] = [];
  const { ctl, actionsCell } = await start({
    DYNAMIC_A: {
      action: () => {
        calls.push('a');
        return true;
      },
      binding: { bindings: ['a'], description: 'Dynamic A' }
    }
  });

  // act: initial binding works
  await ctl.simulateKey('a');
  expect(calls).toEqual(['a']);

  // act: swap actions via the readable source without a new XState snapshot
  const rebound = waitForState(ctl, 'bindings-change', {
    name: 'DYNAMIC_B bound',
    reached: () => 'DYNAMIC_B' in ctl.keys.getCurrentBindings(),
    seen: () => Object.keys(ctl.keys.getCurrentBindings()).join(', ')
  });
  actionsCell.set({
    DYNAMIC_B: {
      action: () => {
        calls.push('b');
        return true;
      },
      binding: { bindings: ['b'], description: 'Dynamic B' }
    }
  });
  await rebound;
  await ctl.simulateKey('a');
  await ctl.simulateKey('b');

  // assert: old key no longer runs, new key runs
  expect(calls).toEqual(['a', 'b']);
});

test('child static actions override parent dynamic actions by ID', async () => {
  // arrange
  const calls: string[] = [];
  const { ctl, actor, received } = await start({
    DYNAMIC_A: {
      action: () => {
        calls.push('dynamic');
        return true;
      },
      binding: { bindings: ['a'], description: 'Dynamic A' }
    }
  });

  // act
  const rebound = waitForState(ctl, 'bindings-change', {
    name: 'static override bound',
    reached: () => ctl.keys.getCurrentBindings().DYNAMIC_A?.description === 'Static override',
    seen: () => String(ctl.keys.getCurrentBindings().DYNAMIC_A?.description)
  });
  actor.send({ type: 'ENTER_CHILD' });
  await rebound;
  await ctl.simulateKey('a');

  // assert: static child action handled 'a' instead of the parent's dynamic action
  expect(calls).toEqual([]);
  expect(received).toContainEqual({ type: 'STATIC' });
});
