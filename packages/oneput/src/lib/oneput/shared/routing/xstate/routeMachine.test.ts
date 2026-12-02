import { describe, expect, it } from 'vitest';
import { Controller } from '../../../controllers/controller.js';
import type { AppObject } from '../../../types.js';
import {
  findApp,
  fromChild,
  resolveRoute,
  routeMachine,
  type AppMap,
  type MachineSnapshot
} from './routeMachine.js';
import { stdMenuItem } from '../../ui/menuItems/stdMenuItem.js';

// Each entry returns its own name instead of an AppObject, so the tests can
// see which entry was found.
const make = (name: string) => () => name as never;

const apps: AppMap<unknown> = {
  welcome: make('welcome'),
  form: { editing: make('form.editing'), confirm: make('form.confirm') },
  done: make('done')
};

describe('findApp', () => {
  it('finds a top-level state', () => {
    const found = findApp('welcome', apps);
    expect(found.path).toBe('welcome');
    expect('make' in found && found.make(undefined, undefined)).toBe('welcome');
  });

  it('walks into a child state when the entry is a map', () => {
    const found = findApp({ form: 'confirm' }, apps);
    expect(found.path).toBe('form.confirm');
    expect('make' in found && found.make(undefined, undefined)).toBe('form.confirm');
  });

  it('stops at a function, so one AppObject covers all children', () => {
    const found = findApp({ form: 'confirm' }, { form: make('form') });
    expect(found.path).toBe('form');
  });

  it('walks several levels', () => {
    const deep: AppMap<unknown> = { form: { editing: { email: make('email') } } };
    expect(findApp({ form: { editing: 'email' } }, deep).path).toBe('form.editing.email');
  });

  it('throws for a state that the map does not have', () => {
    expect(() => findApp({ form: 'review' }, apps)).toThrow("no AppObject for state 'form.review'");
  });

  it('throws for parallel states', () => {
    expect(() => findApp({ form: 'editing', done: undefined }, apps)).toThrow('parallel states');
  });
});

/**
 * An actor as routeMachine sees it, with an EMBEDDED_STUB for XState: `set`
 * moves it to a new snapshot and tells its subscribers. `sent` tracks the
 * events sent to it.
 */
function stubActor(snapshot: MachineSnapshot) {
  let current = snapshot;
  const listeners = new Set<() => void>();
  const sent: unknown[] = [];
  return {
    sent,
    getSnapshot: () => current,
    subscribe(onChange: () => void) {
      listeners.add(onChange);
      return { unsubscribe: () => void listeners.delete(onChange) };
    },
    send(event: unknown) {
      sent.push(event);
    },
    set(next: MachineSnapshot) {
      current = next;
      for (const listener of [...listeners]) listener();
    }
  };
}

type StubActor = ReturnType<typeof stubActor>;

/** An AppObject that says which state made it; Back sends BACK to `actor`. */
const screen = (name: string, actor?: StubActor): AppObject & { name: string } => ({
  name,
  onBack: () => actor?.send({ type: 'BACK' })
});

describe('findApp: fromChild', () => {
  it('stops at a child entry', () => {
    // arrange
    const child = fromChild<StubActor>('flow', { a: make('a') });

    // act
    const found = findApp({ setup: 'whatever' }, { setup: child });

    // assert
    expect(found).toEqual({ path: 'setup', child });
  });
});

describe('resolveRoute', () => {
  const apps = {
    home: make('home'),
    setup: fromChild<StubActor>('flow', {
      keyForm: { providers: make('providers') }
    })
  } as AppMap<never, never>;

  it('key: parent path, child id with instance tag, and child path', () => {
    // arrange
    const child = stubActor({ value: { keyForm: 'providers' } });
    const otherChild = stubActor({ value: { keyForm: 'providers' } });
    const parent = stubActor({ value: 'setup', children: { flow: child } });
    const parentWithOther = stubActor({ value: 'setup', children: { flow: otherChild } });

    // act
    const route = resolveRoute(parent, apps);
    const sameRoute = resolveRoute(parent, apps);
    const otherRoute = resolveRoute(parentWithOther, apps);

    // assert
    expect(route?.key).toMatch(/^setup\/flow#\d+:keyForm\.providers$/);
    expect(sameRoute?.key).toBe(route?.key);
    expect(otherRoute?.key).not.toBe(route?.key);
    expect(route?.make()).toBe('providers');
    expect(route?.actors).toEqual([parent, child]);
  });

  it('not settled: the child is missing or done', () => {
    // arrange
    const missing = stubActor({ value: 'setup', children: {} });
    const done = stubActor({
      value: 'setup',
      children: { flow: stubActor({ value: 'finished', status: 'done' }) }
    });

    // act
    const routes = [resolveRoute(missing, apps), resolveRoute(done, apps)];

    // assert
    expect(routes).toEqual([undefined, undefined]);
  });

  it('single makeApp child: key includes child instance tag; unsettled when missing or done', () => {
    // arrange
    const singleApps = {
      search: fromChild<StubActor>('search', (_snapshot, child) =>
        screen(`search:${String(child.getSnapshot().value)}`, child)
      )
    } as AppMap<never, never>;
    const child = stubActor({ value: 'empty' });
    const otherChild = stubActor({ value: 'empty' });
    const parent = stubActor({ value: 'search', children: { search: child } });
    const parentWithOther = stubActor({ value: 'search', children: { search: otherChild } });
    const missing = stubActor({ value: 'search', children: {} });
    const done = stubActor({
      value: 'search',
      children: { search: stubActor({ value: 'done', status: 'done' }) }
    });

    // act
    const route = resolveRoute(parent, singleApps);
    const sameRoute = resolveRoute(parent, singleApps);
    const otherRoute = resolveRoute(parentWithOther, singleApps);
    const unsettled = [resolveRoute(missing, singleApps), resolveRoute(done, singleApps)];

    // assert
    expect(route?.key).toMatch(/^search\/search#\d+$/);
    expect(sameRoute?.key).toBe(route?.key);
    expect(otherRoute?.key).not.toBe(route?.key);
    expect((route?.make() as AppObject & { name: string }).name).toBe('search:empty');
    expect(route?.actors).toEqual([parent, child]);
    expect(unsettled).toEqual([undefined, undefined]);
  });
});

describe('routeMachine: fromChild', () => {
  /** A parent with `home` and `setup`, which invokes `flow`; the router follows it. */
  function arrange() {
    const ctl = Controller.createNull();
    // The screen that Oneput shows, from its app-change events.
    let shown: string | undefined;
    ctl.events.on('app-change', (change) => {
      shown = (change.current as { name?: string } | null)?.name;
    });
    const current = () => shown;
    const parent = stubActor({ value: 'home', children: {} });
    routeMachine(ctl, parent, {
      home: () => screen('home', parent),
      setup: fromChild<StubActor>('flow', {
        providers: (_snapshot, child) => screen('providers', child),
        provider: (snapshot, child) => screen(`provider ${snapshot.value}`, child)
      })
    });
    return { ctl, parent, current };
  }

  it('routes on the child while the parent is in its state, and follows it', () => {
    // arrange
    const { parent, current } = arrange();
    const child = stubActor({ value: 'providers' });

    // act
    parent.set({ value: 'setup', children: { flow: child } });
    const entered = current();
    child.set({ value: 'provider' });

    // assert
    expect(entered).toBe('providers');
    expect(current()).toBe('provider provider');
  });

  it('a done child keeps its screen until the parent moves on; then the child is dropped', () => {
    // arrange
    const { parent, current } = arrange();
    const child = stubActor({ value: 'providers' });
    parent.set({ value: 'setup', children: { flow: child } });

    // act
    child.set({ value: 'done', status: 'done' });
    const done = current();
    parent.set({ value: 'home', children: {} });
    child.set({ value: 'provider' });

    // assert
    expect(done).toBe('providers');
    expect(current()).toBe('home');
  });

  it('Back: a child screen sends BACK to the child, a parent screen to the parent', () => {
    // arrange
    const { ctl, parent } = arrange();
    const child = stubActor({ value: 'providers' });
    ctl.app.goBack();
    parent.set({ value: 'setup', children: { flow: child } });

    // act
    ctl.app.goBack();

    // assert
    expect(parent.sent).toEqual([{ type: 'BACK' }]);
    expect(child.sent).toEqual([{ type: 'BACK' }]);
  });

  it('a new child for the same state is followed in place of the old one', () => {
    // arrange
    const { parent, current } = arrange();
    const first = stubActor({ value: 'providers' });
    const second = stubActor({ value: 'provider' });
    parent.set({ value: 'setup', children: { flow: first } });

    // act
    parent.set({ value: 'setup', children: { flow: second } });
    const afterSwap = current();
    first.set({ value: 'providers' });
    const afterOldChildChanges = current();
    second.set({ value: 'providers' });

    // assert
    expect(afterSwap).toBe('provider provider');
    expect(afterOldChildChanges).toBe('provider provider');
    expect(current()).toBe('providers');
  });
});

describe('routeMachine: fromChild with MakeApp', () => {
  it('keeps one AppObject across child transitions and done, then replaces it when parent leaves', () => {
    // arrange
    const ctl = Controller.createNull();
    const shown: AppObject[] = [];
    ctl.events.on('app-change', (change) => {
      if (change.current) shown.push(change.current);
    });
    const parent = stubActor({ value: 'home', children: {} });
    routeMachine(ctl, parent, {
      home: () => screen('home', parent),
      search: fromChild<StubActor>('search', (_snapshot, child) => screen('search', child))
    });
    const child = stubActor({ value: 'empty' });

    // act
    parent.set({ value: 'search', children: { search: child } });
    const entered = shown.at(-1);
    child.set({ value: 'debouncing' });
    child.set({ value: 'results' });
    const afterChildTransitions = shown.at(-1);
    child.set({ value: 'done', status: 'done' });
    const whileDone = shown.at(-1);
    parent.set({ value: 'home', children: {} });
    child.set({ value: 'empty' });
    const afterParentLeaves = shown.at(-1);

    // assert
    expect((entered as { name?: string })?.name).toBe('search');
    expect(afterChildTransitions).toBe(entered);
    expect(whileDone).toBe(entered);
    expect((afterParentLeaves as { name?: string })?.name).toBe('home');
    expect(shown.map((app) => (app as { name?: string }).name)).toEqual(['home', 'search', 'home']);
  });

  it('replaces the AppObject when the parent spawns a new child instance under the same state and id', () => {
    // arrange
    const ctl = Controller.createNull();
    const shown: AppObject[] = [];
    ctl.events.on('app-change', (change) => {
      if (change.current) shown.push(change.current);
    });
    const parent = stubActor({ value: 'home', children: {} });
    routeMachine(ctl, parent, {
      home: () => screen('home', parent),
      search: fromChild<StubActor>('search', (_snapshot, child) => screen('search', child))
    });
    const first = stubActor({ value: 'empty' });
    const second = stubActor({ value: 'empty' });
    parent.set({ value: 'search', children: { search: first } });
    const firstApp = shown.at(-1);

    // act
    parent.set({ value: 'search', children: { search: second } });
    const secondApp = shown.at(-1);
    ctl.app.goBack();

    // assert
    expect(secondApp).not.toBe(firstApp);
    expect(first.sent).toEqual([]);
    expect(second.sent).toEqual([{ type: 'BACK' }]);
  });
});

/** A routed AppObject with the menu 'main'; each item calls `onAction`. */
function menuScreen(onAction: () => void = () => {}): AppObject {
  return {
    menu: () => ({
      id: 'main',
      items: ['one', 'two', 'three'].map((id) =>
        stdMenuItem({ id, textContent: id, action: onAction })
      )
    })
  };
}

describe('routeMachine: last-action focus', () => {
  it('remembers the last action per route, for parent and child states, but not for a new child', async () => {
    // arrange
    const ctl = Controller.createNull({ menuOpen: true });
    const parent = stubActor({ value: 'home', children: {} });
    const child = stubActor({ value: 'providers' });
    routeMachine(ctl, parent, {
      home: () => menuScreen(() => parent.set({ value: 'setup', children: { flow: child } })),
      setup: fromChild<StubActor>('flow', {
        providers: (_snapshot, actor) => menuScreen(() => actor.set({ value: 'provider' })),
        provider: () => menuScreen()
      })
    });
    const focused = () => ctl.menu.focusedMenuItem?.id;
    await ctl.menu.invalidate();
    ctl.simulateMenuItemClick('two');
    await ctl.menu.invalidate();
    const focusedInProviders = focused();
    ctl.simulateMenuItemClick('three');
    await ctl.menu.invalidate();

    // act
    child.set({ value: 'providers' });
    await ctl.menu.invalidate();
    const focusedInProvidersAgain = focused();
    parent.set({ value: 'home', children: {} });
    await ctl.menu.invalidate();
    const focusedInHome = focused();
    parent.set({ value: 'setup', children: { flow: stubActor({ value: 'providers' }) } });
    await ctl.menu.invalidate();

    // assert
    expect(focusedInProviders).toBe('one');
    expect(focusedInProvidersAgain).toBe('three');
    expect(focusedInHome).toBe('two');
    expect(focused()).toBe('one');
  });
});
