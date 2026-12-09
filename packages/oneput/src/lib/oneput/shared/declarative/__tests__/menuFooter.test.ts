import { afterEach, expect, test } from 'vitest';
import { Controller } from '../../../controllers/controller.js';
import { fchild, hflex } from '../../../lib/builder.js';
import { cell } from '../../../lib/pull.js';
import type { FChildParams } from '../../../types.js';
import { waitForState } from '../../test/index.js';
import { StandardLayout } from '../../ui/layout/StandardLayout.js';
import { appObjectActor } from '../appObjectActor.js';
import type { ReadableSource } from '../model/Readable.js';
import type { RowParams } from '../model/RowBuilder.js';
import type { ViewDef, ViewFooter } from '../model/ViewDef.js';
import type { LayoutSlots } from '../model/ViewLayout.js';
import type { OneputEvent } from '../oneputEvents.js';
import { standardLayout } from '../standardLayout.js';
import { standardRow } from '../standardRow.js';
import { icons, menuShows } from './notesApp.js';

type ChatEvent = { type: 'RETRY' } | { type: 'QUIET' };
type Footers = { counted: ViewFooter<ChatEvent>; gated: ViewFooter<ChatEvent> };
const layouts = { standard: standardLayout(icons) };
const builders = { default: standardRow };
type ChatView = ViewDef<
  Footers,
  never,
  ChatEvent,
  RowParams<typeof builders>,
  LayoutSlots<typeof layouts>
>;

/** A footer with one button that sends RETRY. */
const retryFooter =
  (text: string): ViewFooter<ChatEvent> =>
  (send) =>
    hflex({
      id: 'footer',
      children: [
        fchild({
          id: 'retry',
          tag: 'button',
          textContent: text,
          attr: { onclick: () => send({ type: 'RETRY' }) }
        })
      ]
    });

const controllers: Controller[] = [];

afterEach(() => {
  for (const ctl of controllers) ctl._destroy();
  controllers.length = 0;
});

/** The text of the footer's button, or undefined when no footer shows. */
function footerText(ctl: Controller) {
  const button = ctl.currentProps.menuUI?.footer?.children?.[0] as FChildParams | undefined;
  return button?.textContent;
}

function footerShows(ctl: Controller, text: string | undefined) {
  return waitForState(ctl, 'set-menu-items', {
    name: `footer "${text}"`,
    reached: () => footerText(ctl) === text,
    seen: () => `footer "${footerText(ctl)}"`
  });
}

/**
 * Run a chat whose root view shows the `footer` source. RETRY counts; QUIET
 * enters a child state whose view clears the footer.
 */
async function runChat(footer: keyof Footers) {
  const ctl = Controller.createNull({ menuOpen: true });
  controllers.push(ctl);
  ctl.app.run({
    layout: {
      layout: (c: Controller, params: object) => StandardLayout.create(c, params, icons),
      params: {}
    }
  });
  const state = { retries: 0, quiet: false };
  const rootView: ChatView = {
    layout: 'standard',
    menu: { id: 'chat', items: [{ id: 'row', params: { text: 'Row' } }], footer: { $from: footer } }
  };
  const quietView: ChatView = { menu: { footer: false } };
  const snapshotOf = () => ({
    machine: { getStateNodeById: (id: string) => ({ path: id === 'root' ? [] : ['root'] }) },
    getMeta: () => ({
      root: { view: rootView },
      ...(state.quiet && { quiet: { view: quietView } })
    }),
    can: () => true,
    context: { ...state }
  });
  let current = snapshotOf();
  const listeners = new Set<() => void>();
  const actor = {
    start() {},
    stop() {},
    send(event: OneputEvent | ChatEvent) {
      if (event.type === 'RETRY') state.retries++;
      else if (event.type === 'QUIET') state.quiet = true;
      else return;
      current = snapshotOf();
      listeners.forEach((listener) => listener());
    },
    getSnapshot: () => current,
    subscribe(onChange: () => void) {
      listeners.add(onChange);
      return { unsubscribe: () => listeners.delete(onChange) };
    }
  };
  const canRetry = cell(true);
  const gated: ReadableSource<ViewFooter<ChatEvent>> = {
    get: () => retryFooter(canRetry.get() ? 'Retry' : 'Wait'),
    subscribe: canRetry.subscribe
  };
  const app = appObjectActor(
    ctl,
    actor,
    {
      slot: {
        counted: ({ context }: typeof current) => retryFooter(`Retries: ${context.retries}`),
        gated
      },
      menuItem: builders
    },
    layouts
  );
  const shown = menuShows(ctl, 'Row');
  ctl.app.run(app);
  await shown;
  return { ctl, actor, state, canRetry };
}

test('snapshot footer', async () => {
  // act
  const { ctl } = await runChat('counted');

  // assert
  expect(ctl.currentProps.menuUI?.footer?.id).toBe('footer');
  expect(footerText(ctl)).toBe('Retries: 0');
});

test('footer button sends', async () => {
  // arrange
  const { ctl, state } = await runChat('counted');
  const button = ctl.currentProps.menuUI?.footer?.children?.[0] as FChildParams;
  const updated = footerShows(ctl, 'Retries: 1');

  // act
  (button.attr?.onclick as () => void)();
  await updated;

  // assert
  expect(state.retries).toBe(1);
});

test('readable footer source', async () => {
  // arrange
  const { ctl, canRetry } = await runChat('gated');
  expect(footerText(ctl)).toBe('Retry');
  const updated = footerShows(ctl, 'Wait');

  // act
  canRetry.set(false);
  await updated;

  // assert
  expect(footerText(ctl)).toBe('Wait');
});

test('child clears footer', async () => {
  // arrange
  const { ctl, actor } = await runChat('counted');
  const cleared = footerShows(ctl, undefined);

  // act
  actor.send({ type: 'QUIET' });
  await cleared;

  // assert
  expect(ctl.currentProps.menuUI?.footer).toBeUndefined();
  expect(ctl.currentProps.menuItems?.map((item) => item.id)).toEqual(['row']);
});
