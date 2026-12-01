import { describe, expect, test } from 'vitest';
import { cell } from '../../../../lib/pull.js';
import type { MenuItem } from '../../../../types.js';
import { slot } from '../../model/Slot.js';
import { rowBuilder } from '../../model/RowBuilder.js';
import { viewLayout } from '../../model/ViewLayout.js';
import type { ViewRow } from '../../model/ViewRow.js';
import type { ViewSources } from '../../model/ViewSources.js';
import { resolveView } from '../resolveView.js';
import { gatherReadables } from '../gatherReadables.js';
import {
  noBindings,
  layouts,
  pageSegments,
  builders,
  type PageEvent,
  type PageSources,
  type Rows,
  type PageView,
  createPages,
  type Snapshot,
  sources,
  click,
  segments,
  text
} from './pages.js';

describe('readable sources', () => {
  /** A registry that mixes readable sources with snapshot functions. */
  function mixedPages() {
    const heading = cell('First');
    const label = cell('Label A');
    const rows = cell<readonly ViewRow<Rows, PageSources, PageEvent>[]>([
      {
        id: 'list-row',
        build: 'badge',
        params: { page: { $from: 'page' } },
        send: { type: 'OPENED', id: 'list-row' }
      },
      { id: 'label-row', params: { text: { $from: 'labelText' } } }
    ]);
    const mixed = {
      ...sources,
      slot: { pageText: heading, labelText: label, page: sources.slot.page },
      menu: { pages: rows }
    } satisfies ViewSources<Snapshot, PageSources, 'pages', PageEvent, typeof builders>;
    const pages = createPages<PageView>({
      layout: 'plain',
      slots: { heading: { $from: 'pageText' } },
      menu: { id: 'pages', $from: 'pages' }
    });
    const render = () =>
      resolveView(pages.snapshot, mixed, layouts, {
        activate: pages.send,
        context: noBindings
      })._unsafeUnwrap();
    return { heading, rows, label, mixed, pages, render };
  }

  test('each source is read by its own structure', () => {
    // arrange
    const { heading, label, render } = mixedPages();
    const before = render();

    // act
    heading.set('Second');
    label.set('Label B');
    const after = render();

    // assert
    const items = after.menu.items as MenuItem[];
    expect(before.layout.params).toEqual({ menuTitle: 'First' });
    expect(after.layout.params).toEqual({ menuTitle: 'Second' });
    expect(items.map((item) => item.id)).toEqual(['list-row', 'label-row']);
    expect(segments(items[0])).toEqual(pageSegments(1));
    expect(text(items[1])).toBe('Label B');
  });

  test('row from a readable list sends its event', () => {
    // arrange
    const { pages, render } = mixedPages();
    const [item] = render().menu.items as MenuItem[];

    // act
    click(item);

    // assert
    expect(item?.id).toBe('list-row');
    expect(pages.snapshot.activated).toBe('list-row');
  });

  test('subscriptions are the readable sources only', () => {
    // arrange
    const { heading, rows, label, mixed } = mixedPages();

    // act
    const subscriptions = gatherReadables(mixed);

    // assert
    expect(subscriptions).toEqual([heading, label, rows]);
  });

  // A callable object with get and subscribe is a snapshot function, so it is called and not subscribed.
  const both = Object.assign(() => 'Called', { get: () => 'Got', subscribe: () => () => {} });

  test('callable with get and subscribe is called, not subscribed', () => {
    // arrange
    const pageText = both;
    const registry = { ...sources, slot: { ...sources.slot, pageText } };
    const pages = createPages<PageView>({
      layout: 'plain',
      slots: { heading: { $from: 'pageText' } },
      menu: { id: 'pages' }
    });

    // act
    const view = resolveView(pages.snapshot, registry, layouts, {
      activate: pages.send,
      context: noBindings
    });

    // assert
    expect(view._unsafeUnwrap().layout.params).toEqual({ menuTitle: 'Called' });
    expect(gatherReadables(registry)).toEqual([]);
  });

  test('an object with subscribe only is not subscribed', () => {
    // arrange
    const registry = { slot: {}, menu: { odd: { subscribe: true } } };

    // act
    const subscriptions = gatherReadables(registry);

    // assert
    expect(subscriptions).toEqual([]);
  });

  test.each([
    ['null', null],
    ['a primitive', 3],
    ['a get-only object', { get: () => 'Got' }]
  ])('%s is not subscribed', (_, odd) => {
    // arrange
    const registry = { slot: {}, menu: { odd } };

    // act
    const subscriptions = gatherReadables(registry as never);

    // assert
    expect(subscriptions).toEqual([]);
  });

  const throwing = {
    get: (): never => {
      throw new Error('Broken');
    },
    subscribe: () => () => {}
  };

  test.each([
    [
      'readable slot',
      { ...sources, slot: { ...sources.slot, pageText: throwing } },
      { menu: { id: 'pages' }, slots: { heading: { $from: 'pageText' } } }
    ],
    [
      'readable list',
      { ...sources, menu: { pages: throwing } },
      { menu: { id: 'pages', $from: 'pages' } }
    ],
    [
      'builder',
      {
        ...sources,
        menuItem: {
          ...sources.menuItem,
          badge: rowBuilder({ params: { page: slot<number>() }, build: throwing.get })
        }
      },
      { menu: { id: 'pages', items: [{ id: 'row', build: 'badge', params: { page: 1 } }] } }
    ]
  ] as const)('%s that throws gives the read error', (_, registry, view) => {
    // arrange
    const pages = createPages<PageView>({ layout: 'plain', ...view });

    // act
    const result = resolveView(pages.snapshot, registry, layouts, {
      activate: pages.send,
      context: noBindings
    });

    // assert
    expect(result._unsafeUnwrapErr()).toBe('Expected each source to read without an error');
  });

  test('layout params that throw give the read error on render and on a values read', () => {
    // arrange
    const heading = cell('First');
    const registry = { ...sources, slot: { ...sources.slot, pageText: heading } };
    const throwingLayouts = {
      ...layouts,
      plain: viewLayout({
        ...layouts.plain,
        params: ({ heading }) => {
          if (heading === 'broken') throw new Error('Broken');
          return { menuTitle: heading };
        }
      })
    };
    const pages = createPages<PageView>({
      layout: 'plain',
      slots: { heading: { $from: 'pageText' } },
      menu: { id: 'pages' }
    });
    const render = () =>
      resolveView(pages.snapshot, registry, throwingLayouts, {
        activate: pages.send,
        context: noBindings
      });
    const view = render()._unsafeUnwrap();

    // act
    heading.set('broken');
    const values = view.readValues();
    const rendered = render();

    // assert
    const error = 'Expected each source to read without an error';
    expect(values._unsafeUnwrapErr()).toBe(error);
    expect(rendered._unsafeUnwrapErr()).toBe(error);
  });

  test('a name that is not enumerable is neither read nor subscribed', () => {
    // arrange
    const slot = {};
    Object.defineProperty(slot, 'pageText', { value: cell('Hidden'), enumerable: false });
    const registry = { ...sources, slot } as typeof sources;
    const pages = createPages<PageView>({
      layout: 'plain',
      slots: { heading: { $from: 'pageText' } },
      menu: { id: 'pages' }
    });

    // act
    const result = resolveView(pages.snapshot, registry, layouts, {
      activate: pages.send,
      context: noBindings
    });

    // assert
    expect(result._unsafeUnwrapErr()).toBe('Expected a source for each name');
    expect(gatherReadables(registry)).toEqual([]);
  });

  test('an object with no get or subscribe is not subscribed', () => {
    // arrange
    const registry = {
      slot: { unused: {} as never },
      menu: { fake: { kind: 'readable' } }
    };

    // act
    const subscriptions = gatherReadables(registry);

    // assert
    expect(subscriptions).toEqual([]);
  });
});
