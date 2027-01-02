import { afterEach, describe, expect, it, vi } from 'vitest';
import { createActor, createMachine } from 'xstate';
import { Controller } from '../../../controllers/controller.js';
import type { AppObject } from '../../../types.js';
import {
  findApp,
  fromChild,
  resolveRoute,
  routeByState,
  type AppMap,
  type MachineSnapshot
} from './routeByState.js';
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
 * An actor as routeByState sees it, with an EMBEDDED_STUB for XState: `set`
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

describe('routeByState: fromChild', () => {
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
    routeByState(ctl, parent, {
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

describe('routeByState: fromChild with MakeApp', () => {
  it('keeps one AppObject across child transitions and done, then replaces it when parent leaves', () => {
    // arrange
    const ctl = Controller.createNull();
    const shown: AppObject[] = [];
    ctl.events.on('app-change', (change) => {
      if (change.current) shown.push(change.current);
    });
    const parent = stubActor({ value: 'home', children: {} });
    routeByState(ctl, parent, {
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
    routeByState(ctl, parent, {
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

describe('routeByState: last menu action', () => {
  /** An AppObject with the menu `id`; each item calls `onPick`, and Back calls `onBack`. */
  const menuApp = (id: string, onPick: () => void, onBack?: () => void): AppObject => ({
    onBack,
    menu: () => ({
      id,
      items: ['one', 'two', 'three'].map((itemId) => stdMenuItem({ id: itemId, action: onPick }))
    })
  });

  it('restores the last pick in a parent state and in a fromChild child state', async () => {
    // arrange
    const ctl = Controller.createNull({ menuOpen: true });
    const parent = stubActor({ value: 'home', children: {} });
    const child = stubActor({ value: 'providers' });
    routeByState(ctl, parent, {
      home: () => menuApp('home', () => parent.set({ value: 'setup', children: { flow: child } })),
      setup: fromChild<StubActor>('flow', {
        providers: (_snapshot, actor) =>
          menuApp(
            'providers',
            () => actor.set({ value: 'provider' }),
            () => parent.set({ value: 'home', children: {} })
          ),
        provider: (_snapshot, actor) =>
          menuApp(
            'provider',
            () => {},
            () => actor.set({ value: 'providers' })
          )
      })
    });
    await ctl.menu.invalidate();
    ctl.simulateMenuItemClick('two');
    await ctl.menu.invalidate();
    ctl.simulateMenuItemClick('three');

    // act
    ctl.app.goBack();
    await ctl.menu.invalidate();
    const focusedInProviders = ctl.menu.focusedMenuItem?.id;
    ctl.app.goBack();
    await ctl.menu.invalidate();

    // assert
    expect(focusedInProviders).toBe('three');
    expect(ctl.menu.focusedMenuItem?.id).toBe('two');
  });
});

describe('routeByState: onError', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  const home: AppObject = {};
  const failed: AppObject = {};

  it('shows the error AppObject when a factory throws, and recovers', () => {
    // arrange
    const ctl = Controller.createNull();
    const actor = stubActor({ value: 'broken' });
    const apps = {
      home: () => home,
      broken: (): AppObject => {
        throw new Error('factory failed');
      }
    };

    // act
    routeByState(ctl, actor, apps, { onError: () => failed });

    // assert
    expect(ctl.app.isCurrent(failed)).toBe(true);

    // act
    actor.set({ value: 'home' });

    // assert
    expect(ctl.app.isCurrent(home)).toBe(true);
  });

  it('shows the error AppObject for an unmapped state, and recovers', () => {
    // arrange
    const ctl = Controller.createNull();
    const actor = stubActor({ value: 'home' });
    const errors: unknown[] = [];
    routeByState(
      ctl,
      actor,
      { home: () => home },
      {
        onError: (error) => {
          errors.push(error);
          return failed;
        }
      }
    );

    // act
    actor.set({ value: 'nowhere' });

    // assert
    expect(ctl.app.isCurrent(failed)).toBe(true);
    expect(errors).toEqual([new Error("routeByState: no AppObject for state 'nowhere'")]);

    // act
    actor.set({ value: 'home' });

    // assert
    expect(ctl.app.isCurrent(home)).toBe(true);
  });

  it('stays on the error AppObject when the next state is not settled', () => {
    // arrange
    const ctl = Controller.createNull();
    const shown: AppObject[] = [];
    ctl.events.on('app-change', (change) => {
      if (change.current) shown.push(change.current);
    });
    const actor = stubActor({ value: 'home' });
    routeByState(ctl, actor, { home: () => home }, { onError: () => failed });

    // act
    actor.set({ value: 'nowhere' });
    actor.set({ value: 'home', status: 'done' });

    // assert
    expect(shown).toHaveLength(2);
    expect(shown[0]).toBe(home);
    expect(shown[1]).toBe(failed);
  });

  it('follows a child that fails to route at the start, so that it recovers', () => {
    // arrange
    const ctl = Controller.createNull();
    const child = stubActor({ value: 'nowhere' });
    const parent = stubActor({ value: 'setup', children: { flow: child } });

    // act
    routeByState(
      ctl,
      parent,
      { setup: fromChild<StubActor>('flow', { providers: () => home }) },
      { onError: () => failed }
    );

    // assert
    expect(ctl.app.isCurrent(failed)).toBe(true);

    // act
    child.set({ value: 'providers' });

    // assert
    expect(ctl.app.isCurrent(home)).toBe(true);
  });

  /** A real actor that fails on FAIL, and the errors that its host hears. */
  function failingActor() {
    const failure = new Error('action failed');
    const actor = createActor(
      createMachine({
        initial: 'home',
        states: {
          home: {
            on: {
              FAIL: {
                actions: () => {
                  throw failure;
                }
              }
            }
          }
        }
      })
    ).start();
    const heard: unknown[] = [];
    actor.subscribe({ error: (error) => heard.push(error) });
    return { actor, failure, heard };
  }

  it('shows the error AppObject for a failed actor, with no uncaught rethrow', () => {
    // arrange
    vi.useFakeTimers();
    const ctl = Controller.createNull();
    const { actor, failure, heard } = failingActor();
    const errors: unknown[] = [];
    routeByState(
      ctl,
      actor,
      { home: () => home },
      {
        onError: (error) => {
          errors.push(error);
          return failed;
        }
      }
    );

    // act
    actor.send({ type: 'FAIL' });

    // assert
    // XState rethrows an unhandled actor error from a timer.
    expect(() => vi.runAllTimers()).not.toThrow();
    expect(ctl.app.isCurrent(failed)).toBe(true);
    expect(errors).toEqual([failure]);
    expect(heard).toEqual([failure]);
  });

  it('without onError, keeps the AppObject of a failed actor, and does not swallow its error', () => {
    // arrange
    vi.useFakeTimers();
    const ctl = Controller.createNull();
    const { actor, failure, heard } = failingActor();
    routeByState(ctl, actor, { home: () => home });

    // act
    actor.send({ type: 'FAIL' });

    // assert
    expect(() => vi.runAllTimers()).toThrow('action failed');
    expect(ctl.app.isCurrent(home)).toBe(true);
    expect(heard).toEqual([failure]);
  });

  it("leaves a followed child's error to its parent, with no uncaught rethrow", () => {
    // arrange
    vi.useFakeTimers();
    const ctl = Controller.createNull();
    const child = createMachine({
      initial: 'work',
      states: {
        work: {
          on: {
            FAIL: {
              actions: () => {
                throw new Error('child failed');
              }
            }
          }
        }
      }
    });
    const actor = createActor(
      createMachine({
        initial: 'setup',
        states: {
          setup: { invoke: { id: 'flow', src: child, onError: 'home' } },
          home: {}
        }
      })
    ).start();
    const work: AppObject = {};
    const errors: unknown[] = [];
    routeByState(
      ctl,
      actor,
      { setup: fromChild('flow', { work: () => work }), home: () => home },
      {
        onError: (error) => {
          errors.push(error);
          return failed;
        }
      }
    );

    // act
    actor.getSnapshot().children.flow?.send({ type: 'FAIL' });

    // assert
    expect(() => vi.runAllTimers()).not.toThrow();
    expect(ctl.app.isCurrent(home)).toBe(true);
    expect(errors).toEqual([]);
  });
});
