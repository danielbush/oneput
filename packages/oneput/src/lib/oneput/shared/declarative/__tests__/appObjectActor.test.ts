import { flushSync, mount, unmount } from 'svelte';
import { writable } from 'svelte/store';
import { afterEach, describe, expect, test } from 'vitest';
import { Controller } from '../../../controllers/controller.js';
import { fchild, hflex } from '../../../lib/builder.js';
import { cell, isPull } from '../../../lib/pull.js';
import type { AppActions, AppLayoutParams, FlexRealChild, UILayout } from '../../../types.js';
import RowHarness from '../../components/WriteSafety.test.svelte';
import { StandardLayout } from '../../ui/layout/StandardLayout.js';
import { StdMenuItemIds } from '../../ui/menuItems/stdMenuItem.js';
import {
  assertMenuId,
  inputFocusSettled,
  swapInputElement,
  waitForState
} from '../../test/index.js';
import { mountOneput } from '../../test/mountOneput.js';
import {
  icons,
  markedView,
  menuShows,
  mod,
  noteView,
  runNotes,
  sendButton,
  sendClick
} from './notesApp.js';
import { focusedRow, inputFocused, rowFocused, runFocus } from './focusApp.js';
import {
  menuText,
  notice,
  noticeShows,
  runValues,
  runValuesOn,
  shownValues,
  titleShows,
  type ValuesMenu
} from './valuesApp.js';
import { appObjectActor, attachAppObjectActor } from '../appObjectActor.js';
import type { ReadableSource } from '../model/Readable.js';
import type { RowParams } from '../model/RowBuilder.js';
import { slot } from '../model/Slot.js';
import type { ViewDef } from '../model/ViewDef.js';
import { viewLayout, type LayoutSlots } from '../model/ViewLayout.js';
import type { ViewSnapshot } from '../model/ViewSnapshot.js';
import type { OneputEvent } from '../oneputEvents.js';
import { standardLayout } from '../standardLayout.js';
import { standardRow } from '../standardRow.js';

type PageEvent = { type: 'NEXT_PAGE' };

type BannerParams = AppLayoutParams & { banner?: string };

/** A test-only layout component: it shows only its banner, in the outer UI. */
const bannerLayout = viewLayout({
  slots: { banner: slot<string>() },
  create: (_ctl, initial: BannerParams) => {
    let settings = initial;
    const layout: UILayout<BannerParams> = {
      configure: (params) => {
        settings = params;
      },
      get outerUI() {
        return hflex({
          id: 'banner',
          children: [fchild({ id: 'banner-text', textContent: settings.banner })]
        });
      }
    };
    return layout;
  },
  params: ({ banner }): BannerParams => ({ banner })
});

const layouts = { standard: standardLayout(icons), banner: bannerLayout };
type Layouts = LayoutSlots<typeof layouts>;
const builders = { default: standardRow };
type Rows = RowParams<typeof builders>;
type PageView = ViewDef<Record<never, never>, never, PageEvent, Rows, Layouts>;
type Page = ViewSnapshot<Record<never, never>, never, PageEvent, Rows, Layouts> & {
  can(event: OneputEvent | PageEvent): boolean;
};

const rootView: PageView = {
  layout: 'standard',
  params: { menuTitle: 'Pages' },
  // Keep typed text after a row click, to see what an input switch does to it.
  settings: { clearInputAfterAction: false },
  menu: {
    id: 'pages',
    items: [
      { id: 'next', params: { text: 'Next page' }, send: { type: 'NEXT_PAGE' } },
      { id: 'help', params: { text: 'Help' } }
    ]
  }
};
const secondView: PageView = {
  menu: { items: [{ id: 'next', params: { text: 'Second page' } }] }
};

/** A two-state actor: root > first | second. NEXT_PAGE moves first to second. */
function createPageActor(second: PageView = secondView, first?: PageView) {
  let state: 'first' | 'second' = 'first';
  const listeners = new Set<() => void>();
  const snapshot = (): Page => ({
    machine: {
      getStateNodeById: (id) => ({ path: id === 'root' ? [] : ['root'] })
    },
    getMeta: () => ({
      root: { view: rootView },
      ...(state === 'first' && first && { first: { view: first } }),
      ...(state === 'second' && { second: { view: second } })
    }),
    can: () => false
  });
  let current = snapshot();
  return {
    start() {},
    stop() {},
    send(event: OneputEvent | PageEvent) {
      if (event.type !== 'NEXT_PAGE') return;
      state = 'second';
      current = snapshot();
      listeners.forEach((listener) => listener());
    },
    getSnapshot: () => current,
    subscribe(onChange: () => void) {
      listeners.add(onChange);
      return { unsubscribe: () => listeners.delete(onChange) };
    }
  };
}

const controllers: Controller[] = [];
const cleanups: (() => void)[] = [];

afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  for (const ctl of controllers) ctl._destroy();
  controllers.length = 0;
});

function runPages(second?: PageView) {
  const ctl = Controller.createNull({ menuOpen: true });
  controllers.push(ctl);
  const home = {
    layout: {
      layout: (c: Controller, params: object) => StandardLayout.create(c, params, icons),
      params: {}
    }
  };
  ctl.app.run(home);
  const app = appObjectActor(
    ctl,
    createPageActor(second),
    { slot: {}, menu: {}, menuItem: builders },
    layouts
  );
  const shown = menuShows(ctl, 'Next page');
  ctl.app.run(app);
  return { ctl, home, app, shown };
}

test('a row sends its named event and the child view patches the row in place', async () => {
  // arrange
  const { ctl, home, app, shown } = runPages();
  await shown;
  const patched = menuShows(ctl, 'Second page');

  // act
  ctl.simulateMenuItemClick('next');
  await patched;

  // assert
  const rows = ctl.currentProps.menuItems;
  const next = new StdMenuItemIds('next');
  expect(rows?.map((row) => row.id)).toEqual(['next', 'help']);
  expect(rows?.[0]?.children?.[0]).toMatchObject({
    children: expect.arrayContaining([
      expect.objectContaining({
        id: next.center,
        children: [expect.objectContaining({ id: next.title, textContent: 'Second page' })]
      })
    ])
  });
  expect(ctl.app.isCurrent(app)).toBe(true);
  ctl.app.goBack();
  expect(ctl.app.isCurrent(home)).toBe(true);
});

test('a loading view shows unfocusable skeleton rows until the next state shows its rows', async () => {
  // arrange
  const ctl = Controller.createNull({ menuOpen: true });
  controllers.push(ctl);
  const actor = createPageActor(secondView, { menu: { loading: 3 } });
  const focused: (string | undefined)[] = [];
  const send = actor.send;
  actor.send = (event) => {
    if (event.type === 'ITEM_FOCUSED') focused.push(event.id);
    send(event);
  };
  const app = appObjectActor(ctl, actor, { slot: {}, menu: {}, menuItem: builders }, layouts);
  const skeletons = menuShows(ctl, 'oneput-skeleton-2');
  ctl.app.run(app);
  await skeletons;
  const skeletonIds = ctl.currentProps.menuItems?.map((row) => row.id);
  const rows = menuShows(ctl, 'Second page');

  // act
  actor.send({ type: 'NEXT_PAGE' });
  await rows;

  // assert
  expect(skeletonIds).toEqual(['oneput-skeleton-0', 'oneput-skeleton-1', 'oneput-skeleton-2']);
  expect(focused.filter((id) => id?.includes('skeleton'))).toEqual([]);
  expect(ctl.currentProps.menuItems?.map((row) => row.id)).toEqual(['next', 'help']);
});

test('a child view switches the input kind on the redraw and keeps the typed text', async () => {
  // arrange
  const { ctl, shown } = runPages({
    params: { input: { kind: 'textarea', rows: 3 } },
    placeholder: 'Note...',
    menu: { items: [{ id: 'next', params: { text: 'Second page' } }] }
  });
  await shown;
  const firstInput = ctl.currentProps.inputUI?.input;
  await ctl.input.typeText('hello');
  const switched = menuShows(ctl, 'Second page');

  // act
  ctl.simulateMenuItemClick('next');
  await switched;

  // assert
  expect(firstInput).toBeUndefined();
  expect(ctl.currentProps.inputUI?.input).toEqual({ kind: 'textarea', rows: 3 });
  expect(ctl.input.getPlaceholder()).toBe('Note...');
  expect(ctl.input.getInputValue()).toBe('hello');
});

test('a view that names another layout shows that layout component', async () => {
  // arrange
  const { ctl, shown } = runPages({
    layout: 'banner',
    slots: { banner: 'Offline' },
    menu: { items: [{ id: 'next', params: { text: 'Second page' } }] }
  });
  await shown;
  const firstLayout = ctl.ui.getLayout();
  const switched = menuShows(ctl, 'Second page');

  // act
  ctl.simulateMenuItemClick('next');
  await switched;

  // assert
  expect(firstLayout).toBeInstanceOf(StandardLayout);
  expect(ctl.ui.getLayout()).not.toBeInstanceOf(StandardLayout);
  expect(ctl.currentProps.outerUI).toMatchObject({
    id: 'banner',
    children: [expect.objectContaining({ textContent: 'Offline' })]
  });
});

test('a readable value change updates the layout and input with no full refresh', async () => {
  // arrange
  const { ctl, cells, trackFullRequests } = await runValues(controllers);
  const valuesBefore = shownValues(ctl);
  const fullRequests = trackFullRequests();
  const updated = titleShows(ctl, 'Title 2');

  // act
  cells.status.set('Status 2');
  cells.title.set('Title 2');
  cells.placeholder.set('Placeholder 2');
  cells.text.set('Text 2');
  await updated;

  // assert
  expect(valuesBefore).toEqual({
    title: 'Title 1',
    status: 'Status 1',
    placeholder: 'Placeholder 1',
    text: 'Text 1'
  });
  expect(shownValues(ctl)).toEqual({
    title: 'Title 2',
    status: 'Status 2',
    placeholder: 'Placeholder 2',
    text: 'Text 2'
  });
  expect(fullRequests).toEqual([]);
});

const fromLive = { $from: 'live' } as const;

test.each<[string, ValuesMenu, 'row' | 'title' | 'live', string, string]>([
  [
    'row param',
    { items: [{ id: 'extra', params: { text: { $from: 'row' } } }] },
    'row',
    new StdMenuItemIds('extra').title,
    'Row 2'
  ],
  [
    'row param that is also the title',
    { items: [{ id: 'extra', params: { text: { $from: 'title' } } }] },
    'title',
    new StdMenuItemIds('extra').title,
    'Title 2'
  ],
  [
    'live param that is also a static param',
    { items: [{ id: 'live', build: 'live', params: { text: fromLive, label: fromLive } }] },
    'live',
    'live-label',
    'Live 2'
  ]
])('a readable %s change rebuilds the rows', async (_, menu, source, node, text) => {
  // arrange
  const { ctl, cells } = await runValues(controllers, menu);
  const rebuilt = menuShows(ctl, text);

  // act
  cells[source].set(text);
  await rebuilt;

  // assert
  expect(menuText(ctl, node)).toBe(text);
});

test('a readable menu list change rebuilds the rows', async () => {
  // arrange
  const { ctl, cells, listRow } = await runValues(controllers, { $from: 'rows' });
  const rebuilt = menuShows(ctl, 'List 2');

  // act
  cells.rows.set([listRow('List 2')]);
  await rebuilt;

  // assert
  expect(menuText(ctl, new StdMenuItemIds('listed').title)).toBe('List 2');
});

test('a readable param of a listed row rebuilds the rows', async () => {
  // arrange
  const { ctl, cells } = await runValues(controllers, { $from: 'rows' });
  const listed = menuShows(ctl, 'Row 1');
  cells.rows.set([{ id: 'listed', params: { text: { $from: 'row' } } }]);
  await listed;
  const rebuilt = menuShows(ctl, 'Row 2');

  // act
  cells.row.set('Row 2');
  await rebuilt;

  // assert
  expect(menuText(ctl, new StdMenuItemIds('listed').title)).toBe('Row 2');
});

test('the same snapshot requests no refresh and a new one requests a full refresh', async () => {
  // arrange
  const { actor, trackFullRequests } = await runValues(controllers);
  const fullRequests = trackFullRequests();

  // act
  actor.notifySame();
  const afterSame = [...fullRequests];
  actor.show({});

  // assert
  expect(afterSame).toEqual([]);
  expect(fullRequests).toEqual(['full']);
});

test.each(['layout first', 'menu first'])(
  'layout and menu readables in the same turn change together, %s',
  async (order) => {
    // arrange
    const { ctl, cells, listRow } = await runValues(controllers, { $from: 'rows' });
    const changes = [
      () => cells.title.set('Title 2'),
      // Unknown builder name forces the full refresh to fail.
      () => cells.rows.set([{ id: 'listed', build: 'missing' as never, params: { text: '' } }])
    ];
    if (order === 'menu first') changes.reverse();
    const failed = noticeShows(ctl, 'Expected a source for each name');

    // act
    for (const change of changes) change();
    await failed;
    const titleAfterError = shownValues(ctl).title;
    const rowAfterError = menuText(ctl, new StdMenuItemIds('listed').title);
    const recovered = menuShows(ctl, 'List 2');
    cells.rows.set([listRow('List 2')]);
    await recovered;

    // assert
    expect(titleAfterError).toBe('Title 1');
    expect(rowAfterError).toBe('List 1');
    expect(shownValues(ctl).title).toBe('Title 2');
    expect(menuText(ctl, new StdMenuItemIds('listed').title)).toBe('List 2');
  }
);

test('a source that throws in a value update notifies, keeps the view, and can recover', async () => {
  // arrange
  const { ctl, cells, sourceThrows, trackFullRequests } = await runValues(controllers);
  const valuesBefore = shownValues(ctl);
  const fullRequests = trackFullRequests();
  const failed = sourceThrows();

  // act
  cells.status.set('broken');
  cells.title.set('Title 2');
  await failed;
  const noticeAfterError = notice(ctl);
  const valuesAfterError = shownValues(ctl);
  const recovered = titleShows(ctl, 'Title 2');
  cells.status.set('Status 2');
  await recovered;

  // assert
  expect(noticeAfterError).toBe('Expected each source to read without an error');
  expect(valuesAfterError).toEqual(valuesBefore);
  expect(shownValues(ctl)).toEqual({ ...valuesBefore, title: 'Title 2', status: 'Status 2' });
  expect(fullRequests).toEqual([]);
});

test('after a full refresh fails, a value change does a full refresh', async () => {
  // arrange
  const { ctl, actor, cells } = await runValues(controllers);
  const added = new StdMenuItemIds('added').title;
  const failed = noticeShows(ctl, 'Expected each source to read without an error');
  cells.status.set('broken');
  actor.show({ items: [{ id: 'added', params: { text: 'Added row' } }] });
  await failed;
  const rowAfterError = menuText(ctl, added);
  const recovered = menuShows(ctl, 'Added row');

  // act
  cells.status.set('Status 2');
  await recovered;

  // assert
  expect(rowAfterError).toBeUndefined();
  expect(shownValues(ctl).status).toBe('Status 2');
  expect(menuText(ctl, added)).toBe('Added row');
});

/** Run the values app in a mounted Oneput, whose props are deep Svelte state. */
async function mountValues(menu: ValuesMenu) {
  const { ctl, target, unmount } = mountOneput();
  cleanups.push(unmount);
  ctl.menu.openMenu();
  const values = await runValuesOn(ctl, menu);
  flushSync();
  return { ...values, textNode: () => target.querySelector('#live-text') };
}

const liveMenu: ValuesMenu = {
  items: [{ id: 'live', build: 'live', params: { text: fromLive } }]
};

test('a live param updates its DOM node with no full refresh', async () => {
  // arrange
  const { cells, textNode, trackFullRequests } = await mountValues(liveMenu);
  const node = textNode();
  const textBefore = node?.textContent?.trim();
  const fullRequests = trackFullRequests();

  // act
  cells.live.set('Live 2');
  flushSync();

  // assert
  expect(textBefore).toBe('Live 1');
  expect(textNode()).toBe(node);
  expect(node?.textContent?.trim()).toBe('Live 2');
  expect(fullRequests).toEqual([]);
});

test('a live param keeps the same Pull in Svelte state after a full refresh', async () => {
  // arrange
  const { ctl, actor, cells, textNode } = await mountValues(liveMenu);
  const pull = menuText(ctl, 'live-text');
  const refreshed = menuShows(ctl, 'New label');

  // act
  actor.show({
    items: [{ id: 'live', build: 'live', params: { text: fromLive, label: 'New label' } }]
  });
  await refreshed;
  flushSync();
  const pullAfter = menuText(ctl, 'live-text');
  cells.live.set('Live 2');
  flushSync();

  // assert
  expect(isPull(pull)).toBe(true);
  expect(pullAfter).toBe(pull);
  expect(textNode()?.textContent?.trim()).toBe('Live 2');
});

test('a live source that throws notifies, keeps its text, and does not stop other updates', async () => {
  // arrange
  // Mount only the row: a mounted notification animates, which the test DOM cannot do.
  const { ctl, cells } = await runValues(controllers, liveMenu);
  const target = document.createElement('div');
  const row = ctl.currentProps.menuItems?.find(({ id }) => id === 'live') as FlexRealChild;
  const component = mount(RowHarness, { target, props: { source: writable(row) } });
  cleanups.push(() => void unmount(component));
  flushSync();
  const textNode = () => target.querySelector('#live-text');

  // act
  // Change only the live source, so that it alone must start the value update.
  cells.live.set('broken');
  // No event follows: this update only notifies.
  await expect.poll(() => notice(ctl)).toBe('Expected each source to read without an error');
  const updated = titleShows(ctl, 'Title 2');
  cells.title.set('Title 2');
  await updated;
  flushSync();
  const textAfterError = textNode()?.textContent?.trim();
  cells.live.set('Live 2');
  flushSync();

  // assert
  expect(shownValues(ctl).title).toBe('Title 2');
  expect(textAfterError).toBe('Live 1');
  expect(textNode()?.textContent?.trim()).toBe('Live 2');
});

test('a row that changes its live source shows only the new source', async () => {
  // arrange
  const { ctl, actor, cells, textNode } = await mountValues(liveMenu);
  const shownText = () => textNode()?.textContent?.trim();
  const switched = menuShows(ctl, 'Switched');
  actor.show({
    items: [{ id: 'live', build: 'live', params: { text: { $from: 'row' }, label: 'Switched' } }]
  });
  await switched;
  flushSync();
  const afterSwitch = shownText();

  // act
  cells.row.set('Row 2');
  cells.live.set('Live 2');
  flushSync();
  const afterBoth = shownText();
  cells.live.set('Live 3');
  flushSync();

  // assert
  expect(afterSwitch).toBe('Row 1');
  expect(afterBoth).toBe('Row 2');
  expect(shownText()).toBe('Row 2');
});

test('a queued value update does not change a child, and resume shows the value', async () => {
  // arrange
  const { ctl, cells } = await runValues(controllers);
  // The update is queued before the child's menu, so it would run first.
  const childShown = assertMenuId(ctl, 'child');

  // act
  cells.placeholder.set('Placeholder 2');
  ctl.app.run({
    menu: () => ({ id: 'child', items: [] }),
    onStart: () => ctl.input.setPlaceholder('Child')
  });
  await childShown;
  const inChild = ctl.input.getPlaceholder();
  const resumed = placeholderShows(ctl, 'Placeholder 2');
  ctl.app.exit();
  await resumed;

  // assert
  expect(inChild).toBe('Child');
  expect(ctl.input.getPlaceholder()).toBe('Placeholder 2');
});

test('owned actor reaching done exits the AppObject and passes output to parent onResume', async () => {
  // arrange
  const ctl = Controller.createNull({ menuOpen: true });
  controllers.push(ctl);
  let resumedWith: unknown;
  const home = {
    layout: {
      layout: (c: Controller, params: object) => StandardLayout.create(c, params, icons),
      params: {}
    },
    onResume(result?: { payload?: unknown }) {
      resumedWith = result?.payload;
    }
  };
  ctl.app.run(home);
  let status: 'active' | 'done' = 'active';
  const listeners = new Set<() => void>();
  const makeSnapshot = () => ({
    machine: { getStateNodeById: () => ({ path: [] }) },
    getMeta: () => ({ root: { view: rootView } }),
    can: () => false,
    status,
    output: status === 'done' ? { picked: 'alpha' } : undefined
  });
  let current = makeSnapshot();
  const actor = {
    start() {},
    stop() {},
    send(event: OneputEvent | PageEvent) {
      if (event.type !== 'NEXT_PAGE') return;
      status = 'done';
      current = makeSnapshot();
      listeners.forEach((listener) => listener());
    },
    getSnapshot: () => current,
    subscribe(onChange: () => void) {
      listeners.add(onChange);
      return { unsubscribe: () => listeners.delete(onChange) };
    }
  };
  const app = appObjectActor(ctl, actor, { slot: {}, menu: {}, menuItem: builders }, layouts);
  const shown = menuShows(ctl, 'Next page');
  ctl.app.run(app);
  await shown;
  const exited = waitForState(ctl, 'app-change', {
    name: 'home to resume',
    reached: () => ctl.app.isCurrent(home),
    seen: () => (ctl.app.isCurrent(app) ? 'still in child app' : 'other app')
  });

  // act
  ctl.simulateMenuItemClick('next');
  await exited;

  // assert
  expect(ctl.app.isCurrent(home)).toBe(true);
  expect(resumedWith).toEqual({ picked: 'alpha' });
});

test('attachAppObjectActor forwards events without start/stop and never exits on BACK or done', async () => {
  // arrange
  const ctl = Controller.createNull({ menuOpen: true });
  controllers.push(ctl);
  const home = {
    layout: {
      layout: (c: Controller, params: object) => StandardLayout.create(c, params, icons),
      params: {}
    }
  };
  ctl.app.run(home);
  const sent: (OneputEvent | PageEvent)[] = [];
  let status: 'active' | 'done' = 'active';
  const listeners = new Set<() => void>();
  const makeSnapshot = () => ({
    machine: { getStateNodeById: () => ({ path: [] }) },
    getMeta: () => ({ root: { view: rootView } }),
    can: () => false,
    status,
    output: status === 'done' ? 'finished' : undefined
  });
  let current = makeSnapshot();
  // No start() or stop() methods, matching XState v5 invoked ActorRef.
  const actor = {
    send(event: OneputEvent | PageEvent) {
      sent.push(event);
    },
    getSnapshot: () => current,
    subscribe(onChange: () => void) {
      listeners.add(onChange);
      return { unsubscribe: () => listeners.delete(onChange) };
    },
    finish() {
      status = 'done';
      current = makeSnapshot();
      listeners.forEach((listener) => listener());
    }
  };
  const app = attachAppObjectActor(ctl, actor, { slot: {}, menu: {}, menuItem: builders }, layouts);
  const shown = menuShows(ctl, 'Next page');
  ctl.app.run(app);
  await shown;

  // act
  await ctl.input.typeText('hi');
  ctl.app.goBack();
  const afterBack = ctl.app.isCurrent(app);
  // The refresh for `done` redraws the layout after `onRefresh`.
  const refreshed = waitForState(ctl, 'set-layout-ui', {
    name: 'the refresh after done',
    reached: () => true,
    seen: () => 'no redraw'
  });
  actor.finish();
  await refreshed;
  const afterDone = ctl.app.isCurrent(app);
  ctl.app.replace({ layout: home.layout });

  // assert
  expect(sent).toContainEqual({ type: 'STARTED' });
  expect(sent).toContainEqual({ type: 'INPUT_CHANGED', value: 'hi' });
  expect(sent).toContainEqual({ type: 'BACK' });
  expect(sent).not.toContainEqual({ type: 'EXITED' });
  expect(afterBack).toBe(true);
  expect(afterDone).toBe(true);
});

test('two synchronous Backs on an owned actor exit once with output and keep home current', async () => {
  // arrange
  const ctl = Controller.createNull({ menuOpen: true });
  controllers.push(ctl);
  const layout = {
    layout: (c: Controller, params: object) => StandardLayout.create(c, params, icons),
    params: {}
  };
  const root = { layout };
  const resumed: unknown[] = [];
  const home = {
    layout,
    onResume(result?: { payload?: unknown }) {
      resumed.push(result?.payload);
    }
  };
  ctl.app.run(root);
  ctl.app.run(home);
  let status: 'active' | 'done' = 'active';
  const listeners = new Set<() => void>();
  const makeSnapshot = () => ({
    machine: { getStateNodeById: () => ({ path: [] }) },
    getMeta: () => ({ root: { view: rootView } }),
    can: (event: OneputEvent | PageEvent) => status === 'active' && event.type === 'BACK',
    status,
    output: status === 'done' ? { picked: 'beta' } : undefined
  });
  let current = makeSnapshot();
  const actor = {
    start() {},
    stop() {},
    send(event: OneputEvent | PageEvent) {
      if (event.type !== 'BACK' || status === 'done') return;
      status = 'done';
      current = makeSnapshot();
      listeners.forEach((listener) => listener());
    },
    getSnapshot: () => current,
    subscribe(onChange: () => void) {
      listeners.add(onChange);
      return { unsubscribe: () => listeners.delete(onChange) };
    }
  };
  const app = appObjectActor(ctl, actor, { slot: {}, menu: {}, menuItem: builders }, layouts);
  const shown = menuShows(ctl, 'Next page');
  ctl.app.run(app);
  await shown;
  const exited = waitForState(ctl, 'app-change', {
    name: 'home to resume',
    reached: () => ctl.app.isCurrent(home),
    seen: () => (ctl.app.isCurrent(app) ? 'still in child app' : 'other app')
  });

  // act
  ctl.app.goBack();
  ctl.app.goBack();
  await exited;

  // assert
  expect(ctl.app.isCurrent(home)).toBe(true);
  expect(resumed).toEqual([{ picked: 'beta' }]);
});

test('attachAppObjectActor does not send EXITED when externally replaced while active', async () => {
  // arrange
  const ctl = Controller.createNull({ menuOpen: true });
  controllers.push(ctl);
  const layout = {
    layout: (c: Controller, params: object) => StandardLayout.create(c, params, icons),
    params: {}
  };
  ctl.app.run({ layout });
  const sent: (OneputEvent | PageEvent)[] = [];
  const snapshot = {
    machine: { getStateNodeById: () => ({ path: [] }) },
    getMeta: () => ({ root: { view: rootView } }),
    can: () => false,
    status: 'active' as const
  };
  const actor = {
    send(event: OneputEvent | PageEvent) {
      sent.push(event);
    },
    getSnapshot: () => snapshot,
    subscribe: () => ({ unsubscribe() {} })
  };
  const app = attachAppObjectActor(ctl, actor, { slot: {}, menu: {}, menuItem: builders }, layouts);
  const shown = menuShows(ctl, 'Next page');
  ctl.app.run(app);
  await shown;

  // act
  ctl.app.replace({ layout });

  // assert
  expect(sent.map(({ type }) => type)).toEqual(['STARTED', 'ITEM_FOCUSED']);
});

test('a view action sends its event when the machine can take it and declines otherwise', async () => {
  // arrange
  const { ctl, state, shown } = runNotes(controllers);
  await shown;

  // act
  const declined = await ctl.simulateKey('Enter', mod);
  await ctl.input.typeText('hello');
  await menuShows(ctl, 'Text: [hello]');
  const saved = await ctl.simulateKey('Enter', mod);
  await ctl.simulateKey('m', mod);

  // assert
  expect(declined.defaultPrevented).toBe(false);
  expect(saved.defaultPrevented).toBe(true);
  expect(state.saved).toEqual(['hello']);
  expect(state.marks).toBe(1);
});

test('a state change replaces and removes view key bindings', async () => {
  // arrange
  const { ctl, state, shown } = runNotes(controllers, ({ marks }) =>
    marks > 0 ? markedView : noteView
  );
  await shown;
  await ctl.input.typeText('hello');
  await menuShows(ctl, 'Text: [hello]');
  const saveKey = () => ctl.keys.getCurrentBindings().SAVE?.bindings[0];
  const rebound = waitForState(ctl, 'bindings-change', {
    name: 'SAVE to move to $mod+s',
    reached: () => saveKey() === '$mod+s',
    seen: () => `SAVE on ${saveKey()}`
  });

  // act
  await ctl.simulateKey('m', mod);
  await rebound;
  await ctl.simulateKey('m', mod);
  await ctl.simulateKey('Enter', mod);
  const savedByOldKey = [...state.saved];
  await ctl.simulateKey('s', mod);

  // assert
  expect(state.marks).toBe(1);
  expect(savedByOldKey).toEqual([]);
  expect(state.saved).toEqual(['hello']);
  expect(ctl.keys.getCurrentBindings()).not.toHaveProperty('MARK');
});

test('a refresh while a modal is open keeps the modal keys', async () => {
  // arrange
  const { ctl, actor, state, shown } = runNotes(controllers);
  await shown;
  ctl.confirm({ message: 'Sure?' });
  const modalKeys = Object.keys(ctl.keys.getCurrentBindings());
  const refreshed = menuShows(ctl, 'Text: [hello]');

  // act
  actor.send({ type: 'INPUT_CHANGED', value: 'hello' });
  await refreshed;
  const keysAfterRefresh = Object.keys(ctl.keys.getCurrentBindings());
  await ctl.simulateKey('Escape');
  await ctl.simulateKey('Enter', mod);

  // assert
  expect(modalKeys).toEqual(['ok', 'cancel']);
  expect(keysAfterRefresh).toEqual(['ok', 'cancel']);
  expect(state.saved).toEqual(['hello']);
});

test('Escape closes Confirm when the app has a cancel action', async () => {
  // arrange
  const { ctl, state, shown } = runNotes(controllers, () => ({
    ...noteView,
    actions: { ...noteView.actions, cancel: { send: { type: 'MARK' } } }
  }));
  await shown;
  ctl.confirm({ message: 'Sure?' });

  // act
  await ctl.simulateKey('Escape');

  // assert
  expect(state.marks).toBe(0);
  expect(Object.keys(ctl.keys.getCurrentBindings())).not.toContain('ok');
});

test('inputSend is enabled while the machine can take its event, and inputValue clears the input', async () => {
  // arrange
  const { ctl, state, shown } = runNotes(controllers);
  await shown;
  const disabledAtStart = sendButton(ctl).attr?.disabled;
  await ctl.input.typeText('hello');
  await menuShows(ctl, 'Text: [hello]');
  const enabledWithText = !sendButton(ctl).attr?.disabled;
  const cleared = menuShows(ctl, 'Text: []');

  // act
  sendClick(ctl)(new MouseEvent('click'));
  await cleared;

  // assert
  expect(disabledAtStart).toBe(true);
  expect(enabledWithText).toBe(true);
  expect(state.saved).toEqual(['hello']);
  expect(ctl.input.getInputValue()).toBe('');
  expect(sendButton(ctl).attr?.disabled).toBe(true);
});

test('a retained inputSend callback sends nothing when the machine cannot take it or the app is not current', async () => {
  // arrange
  const { ctl, actor, state, shown } = runNotes(controllers);
  await shown;
  await ctl.input.typeText('hello');
  await menuShows(ctl, 'Text: [hello]');
  const retained = sendClick(ctl);
  actor.send({ type: 'INPUT_CHANGED', value: '' });

  // act
  retained(new MouseEvent('click'));
  actor.send({ type: 'INPUT_CHANGED', value: 'again' });
  ctl.app.run({ layout: { layout: (c) => StandardLayout.create(c, {}, icons), params: {} } });
  retained(new MouseEvent('click'));

  // assert
  expect(state.saved).toEqual([]);
});

test('a controlled inputValue keeps its whitespace', async () => {
  // arrange
  const { ctl, actor, shown } = runNotes(controllers);
  await shown;
  const shownSpaced = menuShows(ctl, 'Text: [ x ]');

  // act
  actor.send({ type: 'INPUT_CHANGED', value: ' x ' });
  await shownSpaced;

  // assert
  expect(ctl.input.getInputValue()).toBe(' x ');
});

test('a state focuses its row, a keyboard move blurs the input, and a row event focuses it again', async () => {
  // arrange
  const { ctl, state, shown } = runFocus(controllers);
  await shown;
  const blurred = inputFocused(ctl, false);
  await ctl.simulateKey('j', mod);
  await blurred;
  const stateAfterMove = state.state;
  const rowAfterMove = focusedRow(ctl);
  const refocused = inputFocused(ctl, true);

  // act
  ctl.simulateMenuItemClick('go');
  await refocused;

  // assert
  expect(stateAfterMove).toBe('browsing');
  expect(rowAfterMove).toBe('go');
  expect(state.state).toBe('typing');
  expect(focusedRow(ctl)).toBe('input-row');
});

test('a command that keeps the same snapshot applies the focus again', async () => {
  // arrange
  const { ctl, state, shown } = runFocus(controllers);
  await shown;
  // The input focus runs in a later task, thus after the rebuild that Oneput
  // does when it clears the input after the action.
  const settled = inputFocusSettled(ctl, { move: 'focus', ran: true });

  // act
  ctl.simulateMenuItemClick('go');
  const rowAfterClick = focusedRow(ctl);
  await settled;

  // assert
  expect(rowAfterClick).toBe('go');
  expect(state.state).toBe('typing');
  expect(focusedRow(ctl)).toBe('input-row');
});

test('a redraw with the same focus fields keeps the focus that the user moved', async () => {
  // arrange
  const { ctl, state, shown } = runFocus(controllers);
  await shown;
  ctl.menu.focusMenuItemByIndex(0, false, 'pointer');
  const redrawn = menuShows(ctl, 'Input row');

  // act
  await ctl.input.typeText('x');
  await redrawn;

  // assert
  expect(state.text).toBe('x');
  expect(state.state).toBe('typing');
  expect(focusedRow(ctl)).toBe('other');
});

test('input focus from the user sends INPUT_FOCUS_CHANGED once and the state focuses its row', async () => {
  // arrange
  const { ctl, state, shown } = runFocus(controllers);
  await shown;
  const blurred = inputFocused(ctl, false);
  await ctl.simulateKey('j', mod);
  await blurred;
  state.inputFocusEvents.length = 0;
  const onRow = rowFocused(ctl, 'input-row');
  const settled = inputFocusSettled(ctl, { move: 'focus', ran: true });

  // act
  (ctl.currentProps.inputElement as HTMLElement).focus();
  await onRow;
  await settled;

  // assert
  expect(state.state).toBe('typing');
  expect(state.inputFocusEvents).toEqual([true]);
  expect(ctl.input.isFocused).toBe(true);
});

test('input focus sends nothing while a child runs, and resume applies the focus again', async () => {
  // arrange
  const { ctl, app, state, shown } = runFocus(controllers);
  await shown;
  state.inputFocusEvents.length = 0;
  ctl.app.run({ menu: () => ({ id: 'child', items: [] }) });
  const input = ctl.currentProps.inputElement as HTMLElement;
  input.blur();
  input.focus();
  const eventsWhileChild = [...state.inputFocusEvents];
  const resumed = rowFocused(ctl, 'input-row');

  // act
  ctl.app.exit();
  await resumed;

  // assert
  expect(eventsWhileChild).toEqual([]);
  expect(ctl.app.isCurrent(app)).toBe(true);
  expect(focusedRow(ctl)).toBe('input-row');
});

test('a second run of the same AppObject sends one INPUT_FOCUS_CHANGED per focus change', async () => {
  // arrange
  const { ctl, app, home, state, shown } = runFocus(controllers);
  await shown;
  ctl.app.exit();
  const input = ctl.currentProps.inputElement as HTMLElement;
  input.blur();
  const shownAgain = inputFocusSettled(ctl, { move: 'focus', ran: true });
  ctl.app.run(app);
  await shownAgain;
  input.blur();
  state.inputFocusEvents.length = 0;

  // act
  input.focus();

  // assert
  expect(ctl.app.isCurrent(home)).toBe(false);
  expect(state.inputFocusEvents).toEqual([true]);
});

test('an attached actor that starts and resumes in a blurred state keeps the input blurred', async () => {
  // arrange
  const { ctl, app, state, shown } = runFocus(controllers, { initial: 'browsing', attach: true });
  await shown;
  const afterStart = { state: state.state, focused: ctl.input.isFocused };
  const childFocused = inputFocusSettled(ctl, { move: 'focus', ran: true });
  ctl.app.run({ menu: () => ({ id: 'child', items: [] }) });
  await childFocused;
  const blurred = inputFocusSettled(ctl, { move: 'blur', ran: true });

  // act
  ctl.app.exit();
  await blurred;

  // assert
  expect(afterStart).toEqual({ state: 'browsing', focused: false });
  expect(ctl.app.isCurrent(app)).toBe(true);
  expect(state.state).toBe('browsing');
  expect(ctl.input.isFocused).toBe(false);
  expect(state.inputFocusEvents).not.toContain(true);
});

test('a start with the menu closed focuses the view row when the menu opens', async () => {
  // arrange
  const { ctl, shown } = runFocus(controllers, { menuOpen: false });
  await shown;
  const onRow = rowFocused(ctl, 'input-row');

  // act
  await ctl.simulateOpenMenu();
  await onRow;

  // assert
  expect(focusedRow(ctl)).toBe('input-row');
});

test('an exit during STARTED leaves no input focus subscription', async () => {
  // arrange
  const other = { menu: () => ({ id: 'other', items: [] }) };
  let replaced = false;
  const { ctl, app, state } = runFocus(controllers, {
    attach: true,
    menuOpen: false,
    onStarted: (ctl) => {
      if (replaced) return;
      replaced = true;
      ctl.app.replace(other);
    }
  });
  // `other` replaces the app, thus wait for Oneput's focus for `other`.
  const otherFocused = inputFocusSettled(ctl, { move: 'focus', ran: true });
  await otherFocused;
  const replacedAtOnce = ctl.app.isCurrent(other);
  const shownAgain = inputFocusSettled(ctl, { move: 'focus', ran: true });
  ctl.app.run(app);
  await shownAgain;
  const input = ctl.currentProps.inputElement as HTMLElement;
  input.blur();
  state.inputFocusEvents.length = 0;

  // act
  input.focus();

  // assert
  expect(replacedAtOnce).toBe(true);
  expect(ctl.app.isCurrent(app)).toBe(true);
  expect(state.inputFocusEvents).toEqual([true]);
});

test('a menu open in a blurred state keeps the input blurred', async () => {
  // arrange
  const { ctl, state, shown } = runFocus(controllers, { initial: 'browsing' });
  await shown;
  const closed = waitForState(ctl, 'menu-open-change', {
    name: 'the menu to close',
    reached: () => !ctl.menu.isMenuOpen,
    seen: () => `open ${ctl.menu.isMenuOpen}`
  });
  ctl.menu.closeMenu();
  await closed;
  state.inputFocusEvents.length = 0;
  const blurred = inputFocusSettled(ctl, { move: 'blur', ran: true });

  // act
  await ctl.simulateOpenMenu();
  await blurred;

  // assert
  expect(ctl.menu.isMenuOpen).toBe(true);
  expect(state.inputFocusEvents).toEqual([]);
  expect(state.state).toBe('browsing');
  expect(ctl.input.isFocused).toBe(false);
});

test('an input element swap while a focus move waits ends the moves', async () => {
  // arrange
  const { ctl, state, shown } = runFocus(controllers);
  await shown;
  // The row's command applies the typing focus again: the refresh queues a
  // focus, then focuses the row. The swap then blurs the focused old element,
  // and the machine goes to browsing, which queues a blur.
  const refreshed = rowFocused(ctl, 'input-row');
  ctl.simulateMenuItemClick('go');
  await refreshed;
  const blurred = inputFocusSettled(ctl, { move: 'blur', ran: true });

  // act
  swapInputElement(ctl, 'textarea');
  // Only a native focus change can lead to another move, so none means the end.
  const changes: boolean[] = [];
  ctl.input.subscribeFocusChange((focused) => changes.push(focused));
  await blurred;

  // assert
  expect(changes).toEqual([]);
  expect(state.state).toBe('browsing');
});

/** Wait until a menu refresh shows `text` as the placeholder, or now if it does. */
function placeholderShows(ctl: Controller, text: string) {
  const state = {
    name: `placeholder "${text}"`,
    reached: () => ctl.input.getPlaceholder() === text,
    seen: () => `placeholder "${ctl.input.getPlaceholder()}"`
  };
  return state.reached() ? Promise.resolve() : waitForState(ctl, 'set-menu-items', state);
}

test('a slot shows the active keys or none, redraws on a rebind, and stops after exit', async () => {
  // arrange
  const { ctl, shown } = runNotes(controllers, () => ({
    ...noteView,
    placeholder: { $from: 'keys' }
  }));
  await shown;
  // The first render reads the keys before Oneput sets MARK; its event redraws.
  await placeholderShows(ctl, 'submit none, mark $mod+m');
  const defaults = ctl.keys.getDefaultBindings();
  const rebind = (key: string) =>
    ctl.keys.setDefaultBindings({
      ...defaults,
      SUBMIT: { ...defaults.SUBMIT, bindings: [key] }
    });
  const rebound = placeholderShows(ctl, 'submit $mod+s, mark $mod+m');

  // act
  rebind('$mod+s');
  await rebound;
  ctl.app.exit();
  const afterExit = ctl.input.getPlaceholder();
  rebind('$mod+u');
  // A menu update after the rebind: a refresh of the exited app would run before it.
  const updated = waitForState(ctl, 'set-menu-items', {
    name: 'a menu update',
    reached: () => true,
    seen: () => 'none'
  });
  void ctl.menu.invalidate();
  await updated;

  // assert
  expect(ctl.input.getPlaceholder()).toBe(afterExit);
  expect(afterExit).not.toContain('$mod+u');
});

type ActionEvent = { type: 'STATIC' } | { type: 'ENTER_CHILD' };
type ActionSources = { dynamicActions: AppActions };
type ActionView = ViewDef<
  ActionSources,
  never,
  ActionEvent,
  RowParams<typeof builders>,
  LayoutSlots<typeof layouts>
>;

async function startActions(initialActions: AppActions, { menuOpen = true } = {}) {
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
  const received: Array<OneputEvent | ActionEvent> = [];
  let inChild = false;

  const parentView: ActionView = {
    layout: 'standard',
    menu: { id: 'doc', items: [{ id: 'row', params: { text: 'Row' } }] },
    actions: { $from: 'dynamicActions' }
  };
  const childView: ActionView = {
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
      root: { view: parentView },
      ...(inChild && { child: { view: childView } })
    }),
    can: (event: OneputEvent | ActionEvent) =>
      event.type === 'STATIC' || event.type === 'ENTER_CHILD'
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
    send(event: OneputEvent | ActionEvent) {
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

describe('MENU_OPEN_CHANGED', () => {
  test('MENU_OPEN_CHANGED is sent when the menu opens and closes', async () => {
    // arrange
    const { ctl, received } = await startActions({}, { menuOpen: false });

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
      (e): e is Extract<OneputEvent, { type: 'MENU_OPEN_CHANGED' }> =>
        e.type === 'MENU_OPEN_CHANGED'
    );
    expect(openEvents).toEqual([
      { type: 'MENU_OPEN_CHANGED', open: true },
      { type: 'MENU_OPEN_CHANGED', open: false }
    ]);
  });
});

describe('dynamic actions ($from)', () => {
  test('actions: { $from } binds dynamic AppActions and updates when the readable source changes', async () => {
    // arrange
    const calls: string[] = [];
    const { ctl, actionsCell } = await startActions({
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
    const { ctl, actor, received } = await startActions({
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
});
