import type { Controller } from '../../../../controllers/controller.js';
import type { ViewContext } from '../../model/ViewSources.js';
import { resolveView } from '../resolveView.js';
import { appObjectActor, attachAppObjectActor } from '../../appObjectActor.js';
import { layouts, builders, noRegistries } from './viewTypes.js';

/** A context with no keys, for the render calls below. */
const context: ViewContext = { bindingOf: () => undefined };

/** A snapshot whose view, inferred from its literal, is `view` on the 'plain' layout. */
function inferredView<const View>(view: View) {
  return {
    machine: { getStateNodeById: () => ({ path: [] }) },
    getMeta: () => ({ root: { view } }),
    can: () => false
  };
}
/** The render and adapter calls infer no names from an omitted registry. */
function omittedRegistries() {
  const options = { activate: () => {}, context };
  const base = { layout: 'plain', menu: { id: 'menu' } } as const;
  const list = { layout: 'plain', menu: { id: 'menu', $from: 'anything' } } as const;
  const name = { ...base, placeholder: { $from: 'anything' } } as const;
  const actor = <Snapshot>(snapshot: Snapshot) => ({
    start() {},
    stop() {},
    send(_event: { type: string }) {},
    getSnapshot: () => snapshot,
    subscribe: () => ({ unsubscribe() {} })
  });

  resolveView(inferredView(base), noRegistries, layouts, options);
  appObjectActor(ctl, actor(inferredView(base)), noRegistries, layouts);
  attachAppObjectActor(ctl, actor(inferredView(base)), noRegistries, layouts);

  // @ts-expect-error With no 'menu' registry, there is no list to name.
  resolveView(inferredView(list), noRegistries, layouts, options);
  // @ts-expect-error With no 'menu' registry, there is no list to name.
  appObjectActor(ctl, actor(inferredView(list)), noRegistries, layouts);
  // @ts-expect-error With no 'menu' registry, there is no list to name.
  attachAppObjectActor(ctl, actor(inferredView(list)), noRegistries, layouts);

  // @ts-expect-error With no 'slot' registry, there is no source to name.
  resolveView(inferredView(name), noRegistries, layouts, options);
  // @ts-expect-error With no 'slot' registry, there is no source to name.
  appObjectActor(ctl, actor(inferredView(name)), noRegistries, layouts);
  // @ts-expect-error With no 'slot' registry, there is no source to name.
  attachAppObjectActor(ctl, actor(inferredView(name)), noRegistries, layouts);
}

/** A snapshot type inferred from its literal, as from a machine, names a layout that is not there. */
function inferredSnapshot() {
  const snapshot = {
    machine: { getStateNodeById: () => ({ path: [] }) },
    getMeta: () => ({ root: { view: { layout: 'gone' as const, menu: { id: 'menu' } } } })
  };
  const sources = { slot: {}, menu: {}, menuItem: {} };
  // @ts-expect-error The registry has no 'gone' layout.
  return resolveView(snapshot, sources, layouts, { activate: () => {}, context });
}

/** A snapshot whose view, inferred from its literal, fills these slots of 'plain'. */
function plainSnapshot<const Slots>(slots: Slots) {
  return {
    machine: { getStateNodeById: () => ({ path: [] }) },
    getMeta: () => ({ root: { view: { layout: 'plain' as const, slots, menu: { id: 'menu' } } } }),
    can: () => false
  };
}
/** 'plain' declares 'heading', not 'headng'. */
const misspeltSnapshot = () => plainSnapshot({ headng: 'Typo' });
/** 'headng' beside a slot that 'plain' declares. */
const misspeltBesideSnapshot = () => plainSnapshot({ heading: 'Title', headng: 'Typo' });
declare const ctl: Controller;
/** The adapter checks the actor's views against the layouts, so a misspelt slot is an error. */
function misspeltSlot() {
  const actor = {
    start() {},
    stop() {},
    send(_event: { type: string }) {},
    getSnapshot: misspeltSnapshot,
    subscribe: () => ({ unsubscribe() {} })
  };
  const sources = { slot: {}, menu: {}, menuItem: builders };
  // @ts-expect-error 'plain' declares 'heading', not 'headng'.
  appObjectActor(ctl, actor, sources, layouts);
  // @ts-expect-error 'plain' declares 'heading', not 'headng'.
  resolveView(misspeltSnapshot(), sources, layouts, { activate: () => {}, context });
  const besideActor = { ...actor, getSnapshot: misspeltBesideSnapshot };
  // @ts-expect-error 'plain' does not declare 'headng', even beside 'heading'.
  appObjectActor(ctl, besideActor, sources, layouts);
  // @ts-expect-error 'plain' does not declare 'headng', even beside 'heading'.
  resolveView(misspeltBesideSnapshot(), sources, layouts, { activate: () => {}, context });
  // Declared slots only: no error.
  resolveView(plainSnapshot({ heading: 'Title' }), sources, layouts, {
    activate: () => {},
    context
  });
}

void [omittedRegistries, inferredSnapshot, misspeltSlot];
