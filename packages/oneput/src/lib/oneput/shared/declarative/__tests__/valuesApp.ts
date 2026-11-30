/**
 * The values app: a test fixture that shows which kind of refresh ran. Its
 * metadata can change with no new snapshot. Only a full refresh reads the
 * metadata again, thus only that shows the new rows, keys and menu focus.
 */
import { Controller } from '../../../controllers/controller.js';
import { cell } from '../../../lib/pull.js';
import { StandardLayout } from '../../ui/layout/StandardLayout.js';
import { appObjectActor } from '../appObjectActor.js';
import {
  readable,
  type LayoutSlots,
  type RowParams,
  type ViewDef,
  type ViewRow
} from '../interpreter.js';
import { standardLayout } from '../standardLayout.js';
import { standardRow } from '../standardRow.js';
import { focusedRow } from './focusApp.js';
import { icons } from './notesApp.js';

const layouts = { standard: standardLayout(icons) };
const builders = { default: standardRow };
type Rows = RowParams<typeof builders>;
type Sources = Record<'status' | 'title' | 'placeholder' | 'text' | 'row', string>;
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

/** Let all the queued refreshes run: they use only microtasks. */
export function nextTask() {
  return new Promise<void>((resolve) => setTimeout(resolve, 0));
}

/** Run the app. `menu` adds to its menu. */
export async function runValues(controllers: Controller[], menu: ValuesMenu = {}) {
  const ctl = Controller.createNull({ menuOpen: true });
  controllers.push(ctl);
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
    /** Notify with the same snapshot, as XState does for no target and no assign. */
    notifySame: () => listeners.forEach((listener) => listener()),
    /** Notify with a new snapshot. */
    notifyNew() {
      current = snapshot();
      listeners.forEach((listener) => listener());
    }
  };
  /** A source that throws while its text is `'broken'`. */
  const status = {
    ...cells.status,
    get: () => {
      if (cells.status.get() === 'broken') throw new Error('Broken');
      return cells.status.get();
    }
  };
  const app = appObjectActor(
    ctl,
    actor,
    {
      slot: {
        status: readable(status),
        title: readable(cells.title),
        placeholder: readable(cells.placeholder),
        text: readable(cells.text),
        row: readable(cells.row)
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
    /** Change the metadata, with no new snapshot and no notification. */
    changeView: () => {
      state.view = viewOf('new', menu);
    }
  };
}

/** The view that the rows, keys and menu focus come from. */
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

/** The title and status that the layout shows, and the input's texts. */
export function shownValues(ctl: Controller) {
  const layout = JSON.stringify([ctl.currentProps.menuUI?.layoutHeader, ctl.currentProps.outerUI]);
  return {
    title: /Title \d/.exec(layout)?.[0],
    status: /Status \d/.exec(layout)?.[0],
    placeholder: ctl.input.getPlaceholder(),
    text: ctl.input.getInputValue()
  };
}
