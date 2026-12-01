// @vitest-environment jsdom
import { Controller } from '@oneput/oneput';
import { appObjectActor } from '@oneput/oneput/shared/declarative/appObjectActor.js';
import type { ViewFor } from '@oneput/oneput/shared/declarative/model/ViewDef.js';
import type { OneputEvent } from '@oneput/oneput/shared/declarative/oneputEvents.js';
import { standardRow } from '@oneput/oneput/shared/declarative/standardRow.js';
import { waitForState } from '@oneput/oneput/shared/test/index.js';
import { Signal } from '@oneput/signals';
import { afterEach, describe, expect, it } from 'vitest';
import { assign, createActor, setup } from 'xstate';
import { Layout, viewLayouts } from '../layout.js';

const controllers: Controller[] = [];

afterEach(() => {
  for (const ctl of controllers) ctl._destroy();
  controllers.length = 0;
});

type Event = { type: 'WRITE' } | { type: 'MOVE' } | { type: 'COUNT' };

/**
 * Run a parallel XState machine with a nested region. `WRITE` updates an
 * untracked signal, so the row only reflects it after a full refresh.
 */
async function runMachine() {
  const ctl = Controller.createNull({ menuOpen: true });
  controllers.push(ctl);
  ctl.app.run({ layout: { layout: Layout.create, params: {} } });
  const text = new Signal.State('before');
  const content = { slot: { text: () => text.get() }, menuItem: { default: standardRow } };
  const machine = setup({
    types: {
      context: {} as { count: number },
      events: {} as OneputEvent | Event,
      meta: {} as { view?: ViewFor<typeof content, typeof viewLayouts> }
    },
    actions: { write: () => text.set('after') }
  }).createMachine({
    type: 'parallel',
    context: { count: 0 },
    meta: {
      view: {
        layout: 'standard',
        menu: { id: 'text', items: [{ id: 'text', params: { text: { $from: 'text' } } }] }
      }
    },
    on: { WRITE: { actions: 'write' }, COUNT: { actions: assign({ count: 1 }) } },
    states: {
      nested: {
        initial: 'outer',
        states: {
          outer: { initial: 'first', states: { first: { on: { MOVE: 'second' } }, second: {} } }
        }
      },
      still: {}
    }
  });
  const actor = createActor(machine);
  const app = appObjectActor(ctl, actor, content, viewLayouts);
  // Record the refresh requests in the one subscription of each `watch` model. A machine
  // event makes its request at once.
  const refreshes: 'full'[] = [];
  const watch = app.watch!;
  app.watch = () =>
    watch().map((model) => ({
      subscribe: (onChange) =>
        model.subscribe(() => {
          refreshes.push('full');
          onChange();
        })
    }));
  const shown = rowShows(ctl, 'before');
  ctl.app.run(app);
  await shown;
  // Keep only the requests that come after the start.
  refreshes.length = 0;
  return { ctl, actor, refreshes };
}

function rows(ctl: Controller) {
  return JSON.stringify(ctl.currentProps.menuItems);
}

/** Wait until the menu publishes a row with `text`. */
function rowShows(ctl: Controller, text: string) {
  return waitForState(ctl, 'set-menu-items', {
    name: `a row to show "${text}"`,
    reached: () => rows(ctl).includes(text),
    seen: () => rows(ctl)
  });
}

describe('a declarative AppObject with an XState machine', () => {
  it.each([
    ['nested state change', { type: 'MOVE' }],
    ['assign', { type: 'COUNT' }]
  ] as const)('%s: full refresh, but none for an action alone', async (_, event) => {
    // arrange
    const { ctl, actor, refreshes } = await runMachine();
    const refreshed = rowShows(ctl, 'after');

    // act
    actor.send({ type: 'WRITE' });
    const afterWrite = [...refreshes];
    actor.send(event);
    const afterEvent = [...refreshes];
    await refreshed;

    // assert
    expect(afterWrite).toEqual([]);
    expect(afterEvent).toEqual(['full']);
    expect(rows(ctl)).toContain('after');
  });
});
