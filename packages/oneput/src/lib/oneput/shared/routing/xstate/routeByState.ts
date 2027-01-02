import type { Controller } from '../../../controllers/controller.js';
import type { AppObject } from '../../../types.js';
import { routeApp, type RouteOptions } from '../routeApp.js';

/**
 * An XState state value, declared here so that Oneput does not depend on
 * XState: a state name, or an object from parent state to child state value
 * (for example { form: 'editing' }).
 */
export type StateValue = string | { [state: string]: StateValue | undefined };

/**
 * The part of an XState snapshot that routeByState reads: the state value,
 * the status (`done` once the machine reached a final state, `error` once it
 * failed, with the `error`), and the invoked children by invoke id.
 */
export type MachineSnapshot = {
  value: StateValue;
  status?: string;
  error?: unknown;
  children?: { [id: string]: unknown };
};

/**
 * The part of an XState actor that routeByState uses. Any XState actor fits
 * it, so Oneput needs no import from XState.
 */
export type MachineActor<S extends MachineSnapshot> = {
  getSnapshot(): S;
  // With no error listener, XState throws an actor's error as uncaught.
  subscribe(onChange: () => void, onError?: (error: unknown) => void): { unsubscribe(): void };
};

/**
 * Makes the AppObject for a state. It gets the snapshot of the actor whose
 * state it is (the parent, or the child under {@link fromChild}), and that
 * actor, so an AppObject in a child machine can send to the child.
 */
export type MakeApp<S, A = unknown> = (snapshot: S, actor: A) => AppObject;

/**
 * Map from state name to AppObject in the shape of the machine:
 * - {@link MakeApp} (`ROUTED_IMP`): one AppObject for the state and its child states.
 * - {@link AppMap} (`ROUTED_GROUP`): nested states inside the same actor.
 * - {@link fromChild} (`ROUTED_DECL` or `ROUTED_REC`): an invoked child actor.
 */
export type AppMap<S, A = unknown> = { [state: string]: MakeApp<S, A> | AppMap<S, A> | ChildRoute };

/**
 * Map entry for an invoked child actor (`ROUTED_DECL` with {@link MakeApp}, or
 * `ROUTED_REC` with {@link AppMap}). `id` is the invoke id matching
 * `snapshot.children[id]` on the parent.
 */
export class ChildRoute {
  constructor(
    readonly id: string,
    readonly target: AppMap<never, never> | MakeApp<never, never>
  ) {}
}

/**
 * Create a {@link ChildRoute} for the child actor invoked as `id` (`snapshot.children[id]`).
 * Pass a {@link MakeApp} for `ROUTED_DECL` or an {@link AppMap} for `ROUTED_REC`.
 * The AppObject receives the child's snapshot and actor.
 */
export function fromChild<A extends MachineActor<MachineSnapshot>>(
  id: string,
  target: AppMap<ReturnType<A['getSnapshot']>, A> | MakeApp<ReturnType<A['getSnapshot']>, A>
): ChildRoute {
  return new ChildRoute(id, target as AppMap<never, never> | MakeApp<never, never>);
}

/** The entry found for a state value, and the path of state names to it. */
export type Found<S, A = unknown> =
  | { path: string; make: MakeApp<S, A> }
  | { path: string; child: ChildRoute };

/**
 * Walk the state value and the map together, one level at a time, until an
 * entry is a function or a {@link fromChild}. The path (for example
 * 'form.confirm') is part of the key: routeApp replaces the AppObject only
 * when it changes.
 *
 * Throws for parallel states (more than one active child) and for a state
 * that the map does not have.
 */
export function findApp<S, A = unknown>(
  value: StateValue,
  apps: AppMap<S, A>,
  path: string[] = []
): Found<S, A> {
  // value = 'welcome', or { form: 'editing' }
  const [name, child] = typeof value === 'string' ? [value, undefined] : oneChild(value, path);
  const entry = apps[name];
  const at = [...path, name];
  if (entry === undefined)
    throw new Error(`routeByState: no AppObject for state '${at.join('.')}'`);
  if (typeof entry === 'function') return { path: at.join('.'), make: entry };
  if (entry instanceof ChildRoute) return { path: at.join('.'), child: entry };
  if (child === undefined) {
    throw new Error(`routeByState: state '${at.join('.')}' has a map but no child state`);
  }
  return findApp(child, entry, at);
}

function oneChild(value: { [name: string]: StateValue | undefined }, path: string[]) {
  const entries = Object.entries(value);
  if (entries.length !== 1) {
    const at = path.length ? path.join('.') : 'the root';
    throw new Error(`routeByState: parallel states under ${at} are not supported`);
  }
  return entries[0];
}

/**
 * Where an actor's state routes to: the key, how to make its AppObject, and
 * the actors on the way (the parent, then each followed child).
 */
export type Route = { key: string; make: () => AppObject; actors: MachineActor<MachineSnapshot>[] };

const actorIds = new WeakMap<object, number>();
let nextActorId = 0;

/** Stable per-instance ID so a respawned child (for example `reenter: true`) gets a new route key. */
function actorId(actor: object) {
  let id = actorIds.get(actor);
  if (id === undefined) {
    id = ++nextActorId;
    actorIds.set(actor, id);
  }
  return id;
}

/**
 * Resolve `actor`'s active route in `apps`, following {@link fromChild} into
 * invoked children (`ROUTED_DECL` / `ROUTED_REC`).
 * Route keys join segments with `/` and tag each child with `#<id>`, e.g.
 * `'home.search/search#1'` (`ROUTED_DECL`) or `'home.setup/setup#1:keyForm.providers'`
 * (`ROUTED_REC`).
 *
 * Returns `undefined` while unsettled (`actor` or a followed child is `done`, or
 * `snapshot.children[id]` is missing).
 *
 * `visited` collects the actors that it reads, also when it throws.
 */
export function resolveRoute(
  actor: MachineActor<MachineSnapshot>,
  apps: AppMap<never, never>,
  visited: MachineActor<MachineSnapshot>[] = []
): Route | undefined {
  visited.push(actor);
  const snapshot = actor.getSnapshot();
  if (snapshot.status === 'done') return undefined;
  const found = findApp(snapshot.value, apps);
  if ('make' in found) {
    return {
      key: found.path,
      make: () => (found.make as MakeApp<MachineSnapshot, unknown>)(snapshot, actor),
      actors: [actor]
    };
  }
  const child = snapshot.children?.[found.child.id] as MachineActor<MachineSnapshot> | undefined;
  if (!child) return undefined;
  if (typeof found.child.target === 'function') visited.push(child);
  const childSegment = `${found.child.id}#${actorId(child)}`;
  if (typeof found.child.target === 'function') {
    const childSnapshot = child.getSnapshot();
    if (childSnapshot.status === 'done') return undefined;
    const make = found.child.target as MakeApp<MachineSnapshot, unknown>;
    return {
      key: `${found.path}/${childSegment}`,
      make: () => make(childSnapshot, child),
      actors: [actor, child]
    };
  }
  const inner = resolveRoute(child, found.child.target, visited);
  if (!inner) return undefined;
  return {
    key: `${found.path}/${childSegment}:${inner.key}`,
    make: inner.make,
    actors: [actor, ...inner.actors]
  };
}

/**
 * ROUTED_MODE for an XState actor: show the AppObject from `apps` for the
 * actor's current state. A thin layer over routeApp.
 *
 * While the actor is in a state mapped with {@link fromChild}, it routes on
 * the invoked child, and it subscribes to the child as well as the parent.
 * A route that is not settled (see {@link resolveRoute}) keeps the AppObject
 * that is shown.
 *
 * `options.onError` is as for routeApp, and also gets a route that is not
 * settled at the start, and the error of `actor` when it fails. Routing
 * cannot recover from a failed actor.
 *
 * Without `onError`, XState throws the error of `actor` as uncaught. A child's
 * error is ignored here, because its parent gets it: the parent handles it or
 * fails.
 */
export function routeByState<A extends MachineActor<MachineSnapshot>>(
  ctl: Controller,
  actor: A,
  apps: AppMap<ReturnType<A['getSnapshot']>, A>,
  options: RouteOptions = {}
) {
  const root = actor as MachineActor<MachineSnapshot>;
  const map = apps as AppMap<never, never>;
  let current: Route | undefined;
  /** The route now, or the last one while unsettled. With `onError`, a throw forgets it. */
  const resolve = (visited?: MachineActor<MachineSnapshot>[]) => {
    try {
      return (current = resolveRoute(root, map, visited) ?? current);
    } catch (error) {
      // So that an unsettled route does not bring back the one from before the error.
      if (options.onError) current = undefined;
      throw error;
    }
  };
  const get = () => {
    const snapshot = root.getSnapshot();
    if (options.onError && snapshot.status === 'error') throw snapshot.error;
    const route = resolve();
    if (!route) throw new Error('routeByState: the route is not settled');
    return route;
  };
  /** The actors to subscribe to, which can change the route. */
  const actorsOnRoute = () => {
    const visited: MachineActor<MachineSnapshot>[] = [];
    try {
      return resolve(visited)?.actors ?? visited;
    } catch (error) {
      if (!options.onError) throw error;
      // routeApp gets the error from `get`; follow these so that it can recover.
      return visited;
    }
  };
  return routeApp<Route, string>(
    ctl,
    {
      get,
      subscribe: (onChange) =>
        followActors(root, actorsOnRoute, onChange, options.onError && onChange)
    },
    (route) => route.make(),
    (route) => route.key,
    options
  );
}

/**
 * Subscribe to the actors on the current route, and follow the route as it
 * changes: a child that the route enters is subscribed, and one that it
 * leaves is unsubscribed. Returns a function that unsubscribes from all.
 */
function followActors(
  root: MachineActor<MachineSnapshot>,
  actorsOnRoute: () => MachineActor<MachineSnapshot>[],
  onChange: () => void,
  onRootError: (() => void) | undefined
) {
  const followed = new Map<MachineActor<MachineSnapshot>, { unsubscribe(): void }>();
  const follow = () => {
    const actors = new Set([root, ...actorsOnRoute()]);
    for (const [actor, subscription] of followed) {
      if (actors.has(actor)) continue;
      subscription.unsubscribe();
      followed.delete(actor);
    }
    for (const actor of actors) {
      if (followed.has(actor)) continue;
      // A child's parent gets its error. With no listener, XState throws the root's.
      const onError = actor === root ? onRootError : () => {};
      followed.set(actor, actor.subscribe(changed, onError));
    }
  };
  const changed = () => {
    follow();
    onChange();
  };
  follow();
  return () => {
    for (const subscription of followed.values()) subscription.unsubscribe();
    followed.clear();
  };
}
