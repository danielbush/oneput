/**
 * Test fixture that distinguishes value-only updates from full refreshes.
 * Tests can mutate `meta.view` without emitting a new snapshot; only a full
 * refresh re-reads metadata and picks up the new rows, key bindings, and focus.
 */
import { Controller } from '../../../controllers/controller.js';
import { menuItem } from '../../../lib/builder.js';
import { cell, type Cell } from '../../../lib/pull.js';
import { StandardLayout } from '../../ui/layout/StandardLayout.js';
import { appObjectActor } from '../appObjectActor.js';
import { readable } from '../model/Readable.js';
import { rowBuilder, type RowParams } from '../model/RowBuilder.js';
import { live, slot } from '../model/Slot.js';
import type { ViewDef } from '../model/ViewDef.js';
import type { LayoutSlots } from '../model/ViewLayout.js';
import type { ViewRow } from '../model/ViewRow.js';
import { standardLayout } from '../standardLayout.js';
import { standardRow } from '../standardRow.js';
import { focusedRow } from './focusApp.js';
import { icons } from './notesApp.js';

const layouts = { standard: standardLayout(icons) };
const builders = {
  default: standardRow,
  live: rowBuilder({
    params: { text: live<string>(), label: slot<string | undefined>() },
    build: ({ id, params: { text, label } }) =>
      menuItem({
        id,
        children: (b) => [
          b.fchild({ id: `${id}-text`, textContent: text }),
          b.fchild({ id: `${id}-label`, textContent: label })
        ]
      })
  })
};
type Rows = RowParams<typeof builders>;
type Sources = Record<'status' | 'title' | 'placeholder' | 'text' | 'row' | 'live', string>;
type SaveEvent = { type: 'SAVE' };
export type ValuesMenu = NonNullable<ValuesView['menu']>;
type ValuesView = ViewDef<Sources, 'rows', SaveEvent, Rows, LayoutSlots<typeof layouts>>;

const viewOf = (name: 'old' | 'new', menu: ValuesMenu): ValuesView => ({
  layout: 'standard',
  slots: { status: { $from: 'status' } },
  params: { menuTitle: { $from: 'title' } },
  placeholder: { $from: 'placeholder' },
  inputValue: { $from: 'text' },
  inputSend: { send: { type: 'SAVE' } },
  actions: {
    SAVE: {
      send: { type: 'SAVE' },
      binding: { bindings: [name === 'old' ? '$mod+o' : '$mod+u'], description: 'Save' }
    }
  },
  menu: {
    id: 'values',
    focusItem: name,
    ...menu,
    items: [
      { id: 'old', params: { text: `Row of the ${name} view` } },
      { id: 'new', params: { text: 'Other row' } },
      ...(menu.items ?? [])
    ]
  }
});

/** Wait a macrotask so all microtask-queued refreshes finish. */
export function nextTask() {
  return new Promise<void>((resolve) => setTimeout(resolve, 0));
}

/** A source that throws while its cell holds 'broken'. */
function breakable(source: Cell<string>) {
  return {
    ...source,
    get: () => {
      if (source.get() === 'broken') throw new Error('Broken');
      return source.get();
    }
  };
}

/** Start the values app on a null controller, merging optional `menu` config into its view. */
export async function runValues(controllers: Controller[], menu: ValuesMenu = {}) {
  const ctl = Controller.createNull({ menuOpen: true });
  controllers.push(ctl);
  return runValuesOn(ctl, menu);
}

/** Start the values app on `ctl`, for example that of a mounted Oneput. */
export async function runValuesOn(ctl: Controller, menu: ValuesMenu) {
  ctl.app.run({
    layout: {
      layout: (c: Controller, params: object) => StandardLayout.create(c, params, icons),
      params: {}
    }
  });
  const state = { view: viewOf('old', menu), canSave: false };
  const listRow = (text: string): ViewRow<Rows, Sources, SaveEvent> => ({
    id: 'listed',
    params: { text }
  });
  const cells = {
    status: cell('Status 1'),
    title: cell('Title 1'),
    placeholder: cell('Placeholder 1'),
    text: cell('Text 1'),
    row: cell('Row 1'),
    live: cell('Live 1'),
    rows: cell<readonly ViewRow<Rows, Sources, SaveEvent>[]>([listRow('List 1')])
  };
  const snapshot = () => ({
    machine: { getStateNodeById: () => ({ path: [] }) },
    getMeta: () => ({ root: { view: state.view } }),
    can: (event: { type: string }) => event.type === 'SAVE' && state.canSave
  });
  let current = snapshot();
  const listeners = new Set<() => void>();
  const actor = {
    start() {},
    stop() {},
    send() {},
    getSnapshot: () => current,
    subscribe(onChange: () => void) {
      listeners.add(onChange);
      return { unsubscribe: () => listeners.delete(onChange) };
    },
    /** Emit without changing the snapshot reference (like a targetless XState transition with no `assign`). */
    notifySame: () => listeners.forEach((listener) => listener()),
    notifyNew() {
      current = snapshot();
      listeners.forEach((listener) => listener());
    }
  };
  const app = appObjectActor(
    ctl,
    actor,
    {
      slot: {
        status: readable(breakable(cells.status)),
        title: readable(cells.title),
        placeholder: readable(cells.placeholder),
        text: readable(cells.text),
        row: readable(cells.row),
        live: readable(breakable(cells.live))
      },
      menu: { rows: readable(cells.rows) },
      menuItem: builders
    },
    layouts
  );
  ctl.app.run(app);
  await nextTask();
  return {
    ctl,
    actor,
    state,
    cells,
    listRow,
    /** Mutate `meta.view` in place without creating a new snapshot or notifying listeners. */
    changeView: () => {
      state.view = viewOf('new', menu);
    }
  };
}

export function shownStructure(ctl: Controller) {
  const rows = JSON.stringify(ctl.currentProps.menuItems);
  return {
    rows: rows.includes('Row of the old view') ? 'old' : 'new',
    key: ctl.keys.getCurrentBindings().SAVE.bindings[0],
    focus: focusedRow(ctl)
  };
}

export const oldStructure = { rows: 'old', key: '$mod+o', focus: 'old' };
export const newStructure = { rows: 'new', key: '$mod+u', focus: 'new' };

export function shownValues(ctl: Controller) {
  const layout = JSON.stringify([ctl.currentProps.menuUI?.layoutHeader, ctl.currentProps.outerUI]);
  return {
    title: /Title \d/.exec(layout)?.[0],
    status: /Status \d/.exec(layout)?.[0],
    placeholder: ctl.input.getPlaceholder(),
    text: ctl.input.getInputValue()
  };
}
