import { describe, expect, test } from 'vitest';
import type { InputKind } from '../../../../types.js';
import type { RowBuilders } from '../../model/RowBuilder.js';
import type { ViewLayouts } from '../../model/ViewLayout.js';
import type { ViewContext } from '../../model/ViewSources.js';
import { resolveView } from '../resolveView.js';
import {
  noBindings,
  type Footer,
  type TypedParams,
  layouts,
  type PageEvent,
  type PageView,
  type TypedView,
  type MaybeView,
  type InputView,
  type WideView,
  wideLayouts,
  createPages,
  type Snapshot,
  sources,
  wideSources,
  renderView
} from './pages.js';

describe('layouts', () => {
  const footer: Footer = (b) => b.fchild({ textContent: 'Footer' });
  const typedSources = {
    ...sources,
    slot: { ...sources.slot, laterPage: ({ page }: Snapshot) => page > 1, footer: () => footer }
  };

  test.each<[string, Extract<TypedView, { layout: 'typed' }>['slots']]>([
    ['literals', { busy: true, footer }],
    ['sources', { busy: { $from: 'laterPage' }, footer: { $from: 'footer' } }]
  ])('values that are not text reach the layout from %s', (name, slots) => {
    // arrange
    const pages = createPages<TypedView>({ layout: 'typed', slots, menu: { id: 'pages' } });

    // act
    const view = resolveView(pages.snapshot, typedSources, layouts, {
      activate: pages.send,
      context: noBindings
    });

    // assert
    const { params } = view._unsafeUnwrap().layout;
    expect(params).toEqual({ busy: name === 'literals', footer });
    expect((params as TypedParams).footer).toBe(footer);
  });

  test.each<[string, MaybeView]>([
    ['literal', { slots: { note: undefined } }],
    ['source', { slots: { note: { $from: 'maybeNote' } } }]
  ])('undefined slot from a %s leaves the slot to the layout', (_, child) => {
    // arrange
    const registry = {
      ...sources,
      slot: { ...sources.slot, maybeNote: (): string | undefined => undefined }
    };
    const pages = createPages<MaybeView>(
      { layout: 'plain', slots: { heading: 'Parent', note: 'Parent note' }, menu: { id: 'pages' } },
      child
    );

    // act
    const view = resolveView(pages.snapshot, registry, layouts, {
      activate: pages.send,
      context: noBindings
    });

    // assert
    expect(view._unsafeUnwrap().layout.params).toEqual({ menuTitle: 'Parent' });
  });

  test('slots merge by key', () => {
    // arrange
    const pages = createPages<PageView>(
      { layout: 'plain', slots: { heading: 'Parent', note: 'Parent note' }, menu: { id: 'pages' } },
      { slots: { note: { $from: 'pageText' } } }
    );

    // act
    const view = renderView(pages);

    // assert
    expect(view._unsafeUnwrap().layout).toMatchObject({
      name: 'plain',
      params: { menuTitle: 'Parent / Page 1' }
    });
  });

  test('another layout drops the parent slots', () => {
    // arrange
    const pages = createPages<PageView>(
      { layout: 'plain', slots: { heading: 'Pages', note: 'Note' }, menu: { id: 'pages' } },
      { layout: 'bare', slots: { heading: 'Child' } }
    );

    // act
    const view = renderView(pages);

    // assert
    expect(view._unsafeUnwrap().layout).toMatchObject({
      name: 'bare',
      params: { menuTitle: '[Child]' }
    });
  });

  test('params merge by key and reach the layout over its own', () => {
    // arrange
    const pages = createPages<PageView>(
      {
        layout: 'plain',
        slots: { heading: 'Heading' },
        params: { menuTitle: 'Parent', busy: true },
        menu: { id: 'pages' }
      },
      { params: { menuTitle: { $from: 'pageText' } } }
    );

    // act
    const view = renderView(pages);

    // assert
    expect(view._unsafeUnwrap().layout.params).toEqual({ menuTitle: 'Page 1', busy: true });
  });

  test('another layout keeps the params', () => {
    // arrange
    const pages = createPages<PageView>(
      { layout: 'plain', params: { busy: true }, menu: { id: 'pages' } },
      { layout: 'bare', slots: { heading: 'Child' } }
    );

    // act
    const view = renderView(pages);

    // assert
    expect(view._unsafeUnwrap().layout).toMatchObject({
      name: 'bare',
      params: { menuTitle: '[Child]', busy: true }
    });
  });

  test('child clears a param', () => {
    // arrange
    const pages = createPages<PageView>(
      { layout: 'bare', params: { busy: true }, menu: { id: 'pages' } },
      { params: { busy: undefined } }
    );

    // act
    const view = renderView(pages);

    // assert
    expect(view._unsafeUnwrap().layout.params).toEqual({ menuTitle: '[]' });
  });

  test.each<[string, InputView]>([
    ['literal', { layout: 'note', params: { input: undefined }, menu: { id: 'pages' } }],
    ['source', { layout: 'note', params: { input: { $from: 'noInput' } }, menu: { id: 'pages' } }]
  ])('undefined input param from a %s keeps the layout input', (_, view) => {
    // arrange
    const registry = {
      ...sources,
      slot: { ...sources.slot, noInput: (): InputKind | undefined => undefined }
    };
    const pages = createPages<InputView>(view);

    // act
    const result = resolveView(pages.snapshot, registry, layouts, {
      activate: pages.send,
      context: noBindings
    });

    // assert
    expect(result._unsafeUnwrap().layout.params).toEqual({ input: { kind: 'textarea', rows: 3 } });
  });

  test('slot the layout does not declare', () => {
    // arrange
    const pages = createPages<PageView>(
      { layout: 'bare', menu: { id: 'pages' } },
      { slots: { note: 'Offline' } }
    );

    // act
    const view = renderView(pages);

    // assert
    expect(view._unsafeUnwrapErr()).toBe('Expected only slots that the layout declares');
  });

  test('undeclared slot with no value', () => {
    // arrange
    const pages = createPages<PageView>(
      { layout: 'bare', menu: { id: 'pages' } },
      { slots: { note: undefined } }
    );

    // act
    const view = renderView(pages);

    // assert
    expect(view._unsafeUnwrapErr()).toBe('Expected only slots that the layout declares');
  });

  // Layouts cannot declare these names; a view typed apart can still fill them.
  test.each(['toString', '__proto__'])('slot named %s from a view typed apart', (slot) => {
    // arrange
    const pages = createPages<WideView>(
      { layout: 'plain', slots: { heading: 'A' }, menu: { id: 'pages' } },
      { slots: Object.fromEntries([[slot, 'B']]) }
    );

    // act
    const view = resolveView(pages.snapshot, wideSources, wideLayouts, {
      activate: pages.send,
      context: noBindings
    });

    // assert
    expect(view._unsafeUnwrapErr()).toBe('Expected only slots that the layout declares');
  });

  test('input param and placeholder', () => {
    // arrange
    const pages = createPages<PageView>({
      layout: 'plain',
      params: { input: { kind: 'text' } },
      placeholder: 'Type',
      menu: { id: 'pages' }
    });

    // act
    const view = renderView(pages)._unsafeUnwrap();

    // assert
    expect(view.layout.params.input).toEqual({ kind: 'text' });
    expect(view.placeholder).toBe('Type');
  });

  test('child replaces the input', () => {
    // arrange
    const pages = createPages<PageView>(
      {
        layout: 'plain',
        params: { input: { kind: 'textarea', rows: 3 } },
        placeholder: 'Type',
        menu: { id: 'pages' }
      },
      { params: { input: { kind: 'password' } }, placeholder: { $from: 'pageText' } }
    );

    // act
    const view = renderView(pages)._unsafeUnwrap();

    // assert
    expect(view.layout.params.input).toEqual({ kind: 'password' });
    expect(view.placeholder).toBe('Page 1');
  });

  test('child clears the input', () => {
    // arrange
    const pages = createPages<PageView>(
      {
        layout: 'plain',
        params: { input: { kind: 'password' } },
        placeholder: 'Key',
        menu: { id: 'pages' }
      },
      { params: { input: undefined }, placeholder: undefined }
    );

    // act
    const view = renderView(pages)._unsafeUnwrap();

    // assert
    expect(view.layout.params.input).toBeUndefined();
    expect(view.placeholder).toBeUndefined();
  });

  test('no layout', () => {
    // arrange
    const pages = createPages<PageView>({ menu: { id: 'pages' } });

    // act
    const view = renderView(pages);

    // assert
    expect(view._unsafeUnwrapErr()).toBe('Expected a complete active view');
  });
});

/** True when a skeleton row has a detail section. */
function hasDetail(item: unknown) {
  return JSON.stringify(item).includes('oneput__std-menu-item-bottom-center');
}

describe('loading menu', () => {
  test.each<[true | number | { count?: number; detail?: boolean }, number]>([
    [true, 3],
    [5, 5],
    [0, 0],
    [{ detail: true }, 3],
    [{ count: 5, detail: true }, 5]
  ])('loading: %o shows %i skeleton rows in place of the rows', (loading, count) => {
    // arrange
    const pages = createPages<PageView>(
      { layout: 'plain', menu: { id: 'pages', $from: 'pages' } },
      { menu: { loading } }
    );

    // act
    const { menu } = renderView(pages)._unsafeUnwrap();

    // assert
    expect(menu.id).toBe('loading');
    expect(menu.items.map((item) => item && item.id)).toEqual(
      Array.from({ length: count }, (_, i) => `oneput-skeleton-${i}`)
    );
    const detail = typeof loading === 'object' && loading.detail === true;
    expect(menu.items.every((item) => hasDetail(item) === detail)).toBe(true);
  });

  test('a child with loading false shows the rows', () => {
    // arrange
    const pages = createPages<PageView>(
      { layout: 'plain', menu: { id: 'pages', $from: 'pages', loading: true } },
      { menu: { loading: false } }
    );

    // act
    const { menu } = renderView(pages)._unsafeUnwrap();

    // assert
    expect(menu.id).toBe('pages');
    expect(menu.items.map((item) => item && item.id)).toEqual(['list-row']);
  });
});

describe('missing names', () => {
  test.each<[string, WideView]>([
    ['layout', { layout: 'gone', menu: { id: 'pages' } }],
    ['builder', { layout: 'plain', menu: { id: 'pages', items: [{ id: 'row', build: 'gone' }] } }],
    ['list', { layout: 'plain', menu: { id: 'pages', $from: 'gone' } }],
    [
      'slot text',
      { layout: 'plain', slots: { heading: { $from: 'gone' } }, menu: { id: 'pages' } }
    ],
    [
      'row param',
      {
        layout: 'plain',
        menu: { id: 'pages', items: [{ id: 'row', params: { text: { $from: 'gone' } } }] }
      }
    ]
  ])('%s', (_, view) => {
    // arrange
    const pages = createPages(view);

    // act
    const result = resolveView(pages.snapshot, wideSources, wideLayouts, {
      activate: pages.send,
      context: noBindings
    });

    // assert
    expect(result._unsafeUnwrapErr()).toBe('Expected a source for each name');
  });
});

describe('context', () => {
  test('a slot function reads a key from the context', () => {
    // arrange
    const registry = {
      ...sources,
      slot: {
        ...sources.slot,
        labelText: (_: Snapshot, { bindingOf }: ViewContext) => `Next with ${bindingOf('NEXT')}`
      }
    };
    const pages = createPages<PageView>({
      layout: 'plain',
      placeholder: { $from: 'labelText' },
      menu: { id: 'pages' }
    });
    const context: ViewContext = { bindingOf: (id) => (id === 'NEXT' ? '$mod+n' : undefined) };

    // act
    const view = resolveView(pages.snapshot, registry, layouts, {
      activate: pages.send,
      context
    });

    // assert
    expect(view._unsafeUnwrap().placeholder).toBe('Next with $mod+n');
  });
});

describe('omitted registries', () => {
  const { slot: slotSources, menu: menuSources, menuItem: builderSources } = wideSources;

  type Content = Parameters<
    typeof resolveView<
      PageEvent,
      RowBuilders,
      ViewLayouts,
      ReturnType<typeof createPages<WideView>>['snapshot'],
      Record<string, string>,
      string
    >
  >[1];

  /**
   * Render `view` on the 'plain' layout with content that omits a registry. The
   * types of this content declare any name, thus they require both registries:
   * the cast gives the content that only an untyped caller can give.
   */
  function render(content: Partial<Content> & Pick<Content, 'menuItem'>, view: WideView) {
    const pages = createPages<WideView>({ layout: 'plain', ...view });
    return resolveView(pages.snapshot, content as Content, wideLayouts, {
      activate: pages.send,
      context: noBindings
    });
  }

  test.each<[string, Parameters<typeof render>[0]]>([
    ['no slot', { menu: menuSources, menuItem: builderSources }],
    ['no menu', { slot: slotSources, menuItem: builderSources }],
    ['neither', { menuItem: builderSources }]
  ])('%s: literals render', (_, content) => {
    // act
    const view = render(content, {
      slots: { heading: 'Title' },
      menu: { id: 'pages', items: [{ id: 'row', params: { text: 'Row' } }] }
    });

    // assert
    expect(view._unsafeUnwrap().layout.params).toEqual({ menuTitle: 'Title' });
    expect(view._unsafeUnwrap().menu.items.map((item) => item && item.id)).toEqual(['row']);
  });

  test.each<[string, WideView]>([
    ['slot name', { placeholder: { $from: 'pageText' }, menu: { id: 'pages' } }],
    ['list name', { menu: { id: 'pages', $from: 'pages' } }]
  ])('%s with no registry', (_, view) => {
    // act
    const result = render({ menuItem: builderSources }, view);

    // assert
    expect(result._unsafeUnwrapErr()).toBe('Expected a source for each name');
  });
});
