import { describe, expect, test } from 'vitest';
import { menuItem } from '../../../../lib/builder.js';
import { cell, currentValue, isPull } from '../../../../lib/pull.js';
import type { MenuItem } from '../../../../types.js';
import { live, slot } from '../../model/Slot.js';
import { rowBuilder, type RowParams } from '../../model/RowBuilder.js';
import type { ViewDef } from '../../model/ViewDef.js';
import { livePullFor } from '../LivePull.js';
import { resolveView } from '../resolveView.js';
import {
  noBindings,
  layouts,
  type Layouts,
  builders,
  type PageEvent,
  type PageSources,
  sources,
  text
} from './pages.js';

describe('live params', () => {
  const liveBuilders = {
    ...builders,
    live: rowBuilder({
      params: { text: live<string>(), label: slot<string | undefined>() },
      build: ({ id, params: { text, label } }) =>
        menuItem({
          id,
          children: (b) => [b.fchild({ textContent: text }), b.fchild({ textContent: label })]
        })
    })
  };
  type LiveView = ViewDef<PageSources, never, PageEvent, RowParams<typeof liveBuilders>, Layouts>;
  type LiveItems = NonNullable<LiveView['menu']>['items'];

  const textFrom: LiveItems = [
    { id: 'a', build: 'live', params: { text: { $from: 'labelText' } } }
  ];

  function livePages(items: LiveItems, label = cell('Label A'), childItems?: LiveItems) {
    const source = {
      ...label,
      get: () => {
        if (label.get() === 'broken') throw new Error('Broken');
        return label.get();
      }
    };
    const registry = {
      slot: { ...sources.slot, labelText: source },
      menuItem: liveBuilders
    };
    const snapshot = {
      page: 1,
      machine: {
        getStateNodeById: (id: string) => ({ path: id === 'root' ? [] : ['child'] })
      },
      getMeta: () => ({
        root: { view: { layout: 'plain', menu: { id: 'pages', items } } satisfies LiveView },
        ...(childItems && {
          child: { view: { menu: { items: childItems } } satisfies LiveView }
        })
      })
    };
    const render = () =>
      resolveView(snapshot, registry, layouts, {
        activate: (_: PageEvent) => {},
        context: noBindings
      });
    const texts = () => (render()._unsafeUnwrap().menu.items as MenuItem[]).map(text);
    return { label, source, render, texts };
  }

  test('readable gives a Pull and no menu readable', () => {
    // arrange
    const { label, render } = livePages(textFrom);
    const view = render()._unsafeUnwrap();
    const pull = text(view.menu.items[0] as MenuItem);

    // act
    label.set('Label B');

    // assert
    expect(isPull(pull)).toBe(true);
    expect(currentValue(pull)).toBe('Label B');
    expect([...view.menuReadables]).toEqual([]);
  });

  test('same Pull for each row and each render', () => {
    // arrange
    const { texts } = livePages([
      ...(textFrom ?? []),
      { id: 'b', build: 'live', params: { text: { $from: 'labelText' } } }
    ]);

    // act
    const [first, second] = texts();
    const [again] = texts();

    // assert
    expect(isPull(first)).toBe(true);
    expect(second).toBe(first);
    expect(again).toBe(first);
  });

  test.each<[string, LiveItems, string]>([
    ['literal', [{ id: 'a', build: 'live', params: { text: 'Text' } }], 'Text'],
    [
      'snapshot function',
      [{ id: 'a', build: 'live', params: { text: { $from: 'pageText' } } }],
      'Page 1'
    ]
  ])('%s gives a plain value', (_, items, expected) => {
    // arrange
    const { texts } = livePages(items);

    // act
    const shown = texts();

    // assert
    expect(shown).toEqual([expected]);
  });

  test('also in a static param: menu readable', () => {
    // arrange
    const from = { $from: 'labelText' } as const;
    const { source, render } = livePages([
      { id: 'a', build: 'live', params: { text: from, label: from } }
    ]);

    // act
    const view = render()._unsafeUnwrap();

    // assert
    expect(isPull(text(view.menu.items[0] as MenuItem))).toBe(true);
    expect([...view.menuReadables]).toEqual([source]);
  });

  test('source that throws on render', () => {
    // arrange
    const { render } = livePages(textFrom, cell('broken'));

    // act
    const result = render();

    // assert
    expect(result._unsafeUnwrapErr()).toBe('Expected each source to read without an error');
  });

  test('source that throws later: last value, and an error on a values read', () => {
    // arrange
    const { label, render } = livePages(textFrom);
    const view = render()._unsafeUnwrap();
    const pull = text(view.menu.items[0] as MenuItem);
    label.set('Label B');
    const shown = currentValue(pull);

    // act
    label.set('broken');

    // assert
    expect(shown).toBe('Label B');
    expect(currentValue(pull)).toBe('Label B');
    expect(view.checkLive()._unsafeUnwrapErr()).toBe(
      'Expected each source to read without an error'
    );
  });

  test('value seen only by a live check is the fallback', () => {
    // arrange
    const { label, render } = livePages(textFrom);
    const view = render()._unsafeUnwrap();
    const pull = text(view.menu.items[0] as MenuItem);
    label.set('Label B');
    view.checkLive()._unsafeUnwrap();

    // act
    label.set('broken');

    // assert
    expect(currentValue(pull)).toBe('Label B');
  });

  test('child literal over a broken parent source', () => {
    // arrange
    const { render } = livePages(textFrom, cell('broken'), [
      { id: 'a', build: 'live', params: { text: 'Child text' } }
    ]);

    // act
    const view = render()._unsafeUnwrap();

    // assert
    expect(text(view.menu.items[0] as MenuItem)).toBe('Child text');
    expect(view.checkLive().isOk()).toBe(true);
  });

  test('unknown source name', () => {
    // arrange
    const { render } = livePages([
      { id: 'a', build: 'live', params: { text: { $from: 'gone' as 'labelText' } } }
    ]);

    // act
    const result = render();

    // assert
    expect(result._unsafeUnwrapErr()).toBe('Expected a source for each name');
  });

  test.each([
    ['null', null],
    ['a primitive', 3],
    ['a get-only object', { get: () => 'Got' }]
  ])('live param from %s gives the read error', (_, odd) => {
    // arrange
    const { render } = livePages(textFrom);
    const registry = { slot: { labelText: odd }, menuItem: liveBuilders };
    const snapshot = {
      page: 1,
      machine: { getStateNodeById: () => ({ path: [] }) },
      getMeta: () => ({
        root: { view: { layout: 'plain', menu: { id: 'pages', items: textFrom } } }
      })
    };

    // act
    const result = resolveView(snapshot as never, registry as never, layouts, {
      activate: (_: PageEvent) => {},
      context: noBindings
    });

    // assert
    expect(render().isOk()).toBe(true);
    expect(result._unsafeUnwrapErr()).toBe('Expected each source to read without an error');
  });
});

describe('livePullFor', () => {
  test('failed first read, then cached, then a failed read keeps the pull and last value', () => {
    // arrange
    const state = { value: 'broken' };
    const source = {
      get: () => {
        if (state.value === 'broken') throw new Error('Broken');
        return state.value;
      },
      subscribe: () => () => {}
    };
    const first = livePullFor(source);
    state.value = 'Good';
    const second = livePullFor(source)._unsafeUnwrap();
    const third = livePullFor(source)._unsafeUnwrap();

    // act
    state.value = 'broken';
    const failed = livePullFor(source);

    // assert
    expect(first._unsafeUnwrapErr()).toBe('Expected each source to read without an error');
    expect(third).toBe(second);
    expect(failed._unsafeUnwrapErr()).toBe('Expected each source to read without an error');
    expect(second.get()).toBe('Good');
    expect(livePullFor({ ...source, get: () => 'x' }).isOk()).toBe(true);
    state.value = 'Later';
    expect(livePullFor(source)._unsafeUnwrap()).toBe(second);
  });
});
