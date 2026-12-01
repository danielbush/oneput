/**
 * The values app: a test fixture for full refreshes and value updates. Its
 * sources are cells, and `actor.show` makes a new snapshot with another menu.
 * Thus only a full refresh can show the new menu's rows.
 *
 * Its view has no actions. Their keys would cause a second full refresh after
 * the start, which could hide a wrong value update.
 */
import { Controller } from '../../../controllers/controller.js';
import { menuItem } from '../../../lib/builder.js';
import { cell, notifier, type Cell } from '../../../lib/pull.js';
import { walk } from '../../../lib/utils.js';
import type { FChildParams, MenuItem } from '../../../types.js';
import { waitFor, waitForState } from '../../test/index.js';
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
import { icons, menuShows } from './notesApp.js';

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
type ValuesView = ViewDef<Sources, 'rows', never, Rows, LayoutSlots<typeof layouts>>;
export type ValuesMenu = NonNullable<ValuesView['menu']>;
type ValuesRow = ViewRow<Rows, Sources, never>;

const viewOf = (menu: ValuesMenu): ValuesView => ({
  layout: 'standard',
  slots: { status: { $from: 'status' } },
  params: { menuTitle: { $from: 'title' } },
  placeholder: { $from: 'placeholder' },
  inputValue: { $from: 'text' },
  menu: {
    id: 'values',
    ...menu,
    items: [{ id: 'first', params: { text: 'First row' } }, ...(menu.items ?? [])]
  }
});

/** Start the values app on a null controller, with `menu` added to its view. */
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
  const listRow = (text: string): ValuesRow => ({ id: 'listed', params: { text } });
  const cells = {
    status: cell('Status 1'),
    title: cell('Title 1'),
    placeholder: cell('Placeholder 1'),
    text: cell('Text 1'),
    row: cell('Row 1'),
    live: cell('Live 1'),
    rows: cell<readonly ValuesRow[]>([listRow('List 1')])
  };
  const broken = notifier();
  /** A source that throws while its cell holds 'broken'. It first notifies `broken`. */
  const breakable = (source: Cell<string>) => ({
    ...source,
    get: () => {
      if (source.get() === 'broken') {
        broken.notify();
        throw new Error('Broken');
      }
      return source.get();
    }
  });
  const snapshotOf = (view: ValuesView) => ({
    machine: { getStateNodeById: () => ({ path: [] }) },
    getMeta: () => ({ root: { view } }),
    can: () => false
  });
  let current = snapshotOf(viewOf(menu));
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
    /** Notify with the same snapshot, as XState does when a transition changes nothing in it. */
    notifySame: () => listeners.forEach((listener) => listener()),
    /** Go to a new snapshot, whose view has `menu`. */
    show(menu: ValuesMenu) {
      current = snapshotOf(viewOf(menu));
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
  // Record the full refresh requests in the one subscription of each `watch` model.
  const trackers: 'full'[][] = [];
  const watch = app.watch!;
  app.watch = () =>
    watch().map((model) => ({
      subscribe: (onChange) =>
        model.subscribe(() => {
          for (const data of trackers) data.push('full');
          onChange();
        })
    }));
  const shown = menuShows(ctl, 'First row');
  ctl.app.run(app);
  await shown;
  return {
    ctl,
    actor,
    cells,
    listRow,
    /**
     * Track the full refreshes that the app's `watch` models request. A change
     * to a source or the snapshot makes its request at once, so a test can
     * check for no request with no wait.
     */
    trackFullRequests() {
      const data: 'full'[] = [];
      trackers.push(data);
      return data;
    },
    /** Wait until a source throws. The refresh that reads it ends in the same turn. */
    sourceThrows: () =>
      waitFor(broken.subscribe, {
        name: 'a source to throw',
        reached: () => true,
        seen: () => 'no throw'
      })
  };
}

function shownTitle(ctl: Controller) {
  const header = ctl.currentProps.menuUI?.layoutHeader?.children?.find(
    (child) => child && child.classes?.includes('oneput__menu-item-header')
  );
  return header && header.type === 'fchild' ? header.textContent : undefined;
}

function shownStatus(ctl: Controller) {
  const outerRight = ctl.currentProps.outerUI?.children?.[1];
  return outerRight && outerRight.type === 'fchild' ? outerRight.textContent : undefined;
}

export function shownValues(ctl: Controller) {
  return {
    title: shownTitle(ctl),
    status: shownStatus(ctl),
    placeholder: ctl.input.getPlaceholder(),
    text: ctl.input.getInputValue()
  };
}

/** Wait until a layout redraw shows `title`. */
export function titleShows(ctl: Controller, title: string) {
  return waitForState(ctl, 'set-layout-ui', {
    name: `title "${title}"`,
    reached: () => shownTitle(ctl) === title,
    seen: () => `title "${shownTitle(ctl)}"`
  });
}

/** The text of the notification, if one shows. */
export function notice(ctl: Controller) {
  const message = ctl.currentProps.injectUI?.inner?.children?.[0];
  return message && message.type === 'fchild' ? message.textContent : undefined;
}

/** Wait until a full refresh fails and notifies `text`. Oneput redraws the layout after it. */
export function noticeShows(ctl: Controller, text: string) {
  return waitForState(ctl, 'set-layout-ui', {
    name: `notification "${text}"`,
    reached: () => notice(ctl) === text,
    seen: () => `notification "${notice(ctl)}"`
  });
}

/** The `textContent` prop of the menu node `id`. For a `live` param it is a `Pull`. */
export function menuText(ctl: Controller, id: string) {
  let found: FChildParams | undefined;
  for (const row of ctl.currentProps.menuItems ?? []) {
    walk(row as MenuItem, (child) => {
      if (child.type === 'fchild' && child.id === id) found = child as FChildParams;
    });
  }
  return found?.textContent;
}
