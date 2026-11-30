// @vitest-environment jsdom
import { Controller } from '@oneput/oneput';
import { appObjectActor } from '@oneput/oneput/shared/declarative/appObjectActor.js';
import type { ViewFor } from '@oneput/oneput/shared/declarative/interpreter.js';
import type { OneputEvent } from '@oneput/oneput/shared/declarative/oneputEvents.js';
import { standardRow } from '@oneput/oneput/shared/declarative/standardRow.js';
import { Signal } from '@oneput/signals';
import { afterEach, describe, expect, it } from 'vitest';
import { assign, createActor, setup } from 'xstate';
import { Layout, viewLayouts } from '../layout.js';

const controllers: Controller[] = [];

afterEach(() => {
  for (const ctl of controllers) ctl._destroy();
  controllers.length = 0;
});

/** Let all the queued refreshes run: they use only microtasks. */
function nextTask() {
  return new Promise<void>((resolve) => setTimeout(resolve, 0));
}

type Event = { type: 'WRITE' } | { type: 'MOVE' } | { type: 'COUNT' };

/**
 * Run a parallel XState machine with a nested region. WRITE writes a signal
 * that is not a readable source, thus a row shows it only after a full refresh.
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
  ctl.app.run(appObjectActor(ctl, actor, content, viewLayouts));
  await nextTask();
  return { ctl, actor };
}

function rowShows(ctl: Controller, text: string) {
  return JSON.stringify(ctl.currentProps.menuItems).includes(text);
}

describe('a declarative AppObject with an XState machine', () => {
  it.each([
    ['nested state change', { type: 'MOVE' }],
    ['assign', { type: 'COUNT' }]
  ] as const)('%s: full refresh, but none for an action alone', async (_, event) => {
    // arrange
    const { ctl, actor } = await runMachine();

    // act
    actor.send({ type: 'WRITE' });
    await nextTask();
    const unchangedByWrite = rowShows(ctl, 'before');
    actor.send(event);
    await nextTask();

    // assert
    expect(unchangedByWrite).toBe(true);
    expect(rowShows(ctl, 'after')).toBe(true);
  });
});
