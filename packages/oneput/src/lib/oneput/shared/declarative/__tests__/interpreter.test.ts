import { afterEach, describe, expect, test } from 'vitest';
import { Controller } from '../../../controllers/controller.js';
import { menuItem, type FlexChildBuilder } from '../../../lib/builder.js';
import { cell, currentValue, isPull } from '../../../lib/pull.js';
import type {
  AppLayoutParams,
  FChildParams,
  InputKind,
  MenuItem,
  UILayout
} from '../../../types.js';
import {
  renderActiveView,
  rowBuilder,
  viewLayout,
  type LayoutSlots,
  type RowBuilders,
  type RowParams,
  type ViewDef,
  live,
  readable,
  slot,
  sourceSubscriptions,
  type ViewLayouts,
  type ViewRow,
  type ViewContext,
  type ViewSources
} from '../interpreter.js';

/** A context with no key for any action. */
const noBindings: ViewContext = { bindingOf: () => undefined };

/** A layout component. These tests do not show it. */
function component(_ctl: Controller, _params: AppLayoutParams): UILayout {
  return { configure: () => {} };
}

/** Content that a layout builds in place. */
type Footer = (b: FlexChildBuilder) => FChildParams;
type TypedParams = AppLayoutParams & { busy?: boolean; footer?: Footer };

/** Test-only layouts: the interpreter knows no layout of its own. */
const layouts = {
  plain: viewLayout({
    slots: { heading: slot<string>(), note: slot<string>() },
    create: component,
    params: ({ heading, note }) => ({ menuTitle: [heading, note].filter(Boolean).join(' / ') })
  }),
  bare: viewLayout({
    slots: { heading: slot<string>() },
    create: component,
    params: ({ heading }) => ({ menuTitle: `[${heading ?? ''}]` })
  }),
  // Keeps its values as they are, to show what reaches the layout.
  typed: viewLayout({
    slots: { busy: slot<boolean>(), footer: slot<Footer>() },
    create: (ctl, params: TypedParams) => component(ctl, params),
    params: ({ busy, footer }): TypedParams => ({ busy, footer })
  }),
  // Gives its own input kind, to show when a view's input param applies.
  note: viewLayout({
    slots: {},
    create: component,
    params: () => ({ input: { kind: 'textarea', rows: 3 } })
  })
};

type Layouts = LayoutSlots<typeof layouts>;

function pageSegments(page: number) {
  return [{ text: 'Page ' }, { text: String(page), emphasis: true }];
}

/** Test-only row builders: the interpreter knows no row of its own. */
const builders = {
  // Shows its text and detail as one text, to show which params reach it.
  default: rowBuilder({
    params: { text: slot<string>(), detail: slot<string | undefined>() },
    build: ({ id, params: { text, detail } }, activate) =>
      menuItem({
        id,
        action: activate,
        children: (b) => [b.fchild({ textContent: [text, detail].filter(Boolean).join(': ') })]
      })
  }),
  badge: rowBuilder({
    params: { page: slot<number>() },
    build: ({ id, params: { page } }, activate) =>
      menuItem({
        id,
        action: activate,
        children: (b) => [b.fchild({ textSegments: pageSegments(page) })]
      })
  }),
  // Takes data with a `from` field, as a chat message has.
  message: rowBuilder({
    params: { message: slot<{ text: string; from?: string }>() },
    build: ({ id, params: { message } }) =>
      menuItem({
        id,
        children: (b) => [b.fchild({ textContent: `${message.from}: ${message.text}` })]
      })
  })
};

type PageEvent = { type: 'NEXT_PAGE' } | { type: 'PREVIOUS_PAGE' } | { type: 'OPENED'; id: string };
type PageSources = { pageText: string; labelText: string; page: number };
type Rows = RowParams<typeof builders>;
type PageView = ViewDef<PageSources, 'pages', PageEvent, Rows, Layouts>;
type TypedSources = PageSources & { laterPage: boolean; footer: Footer };
type TypedView = ViewDef<TypedSources, never, never, Rows, Layouts>;
type MaybeView = ViewDef<
  PageSources & { maybeNote: string | undefined },
  'pages',
  PageEvent,
  Rows,
  Layouts
>;
type InputView = ViewDef<
  PageSources & { noInput: InputKind | undefined },
  'pages',
  PageEvent,
  Rows,
  Layouts
>;
/** A view type that a machine declares apart from its sources: any name type-checks. */
type WideView = ViewDef<
  Record<string, string>,
  string,
  PageEvent,
  Record<string, Record<string, string>>,
  Record<string, Record<string, string>>
>;

/** The same layouts, typed with any names as a registry declared apart from its views. */
const wideLayouts: ViewLayouts = layouts;

/**
 * An actor whose events change its page and its last activated row.
 * Its active states are nested: each view is the child of the one before.
 */
function createPages<View extends PageView | WideView | TypedView | InputView | MaybeView>(
  ...views: View[]
) {
  const state = { page: 1, activated: null as string | null };
  const pages = {
    send(event: PageEvent) {
      if (event.type === 'NEXT_PAGE') state.page += 1;
      else if (event.type === 'PREVIOUS_PAGE') state.page -= 1;
      else state.activated = event.id;
      pages.snapshot = snapshotOf();
    },
    snapshot: snapshotOf()
  };
  function snapshotOf() {
    return {
      ...state,
      machine: {
        getStateNodeById: (id: string) => ({ path: Array.from({ length: Number(id) }, String) })
      },
      getMeta: () => Object.fromEntries(views.map((view, depth) => [String(depth), { view }]))
    };
  }
  return pages;
}

type Snapshot = { page: number };

const sources = {
  slot: {
    pageText: ({ page }: Snapshot) => `Page ${page}`,
    labelText: () => 'Label',
    page: ({ page }: Snapshot) => page
  },
  menu: {
    pages: () => [
      {
        id: 'list-row',
        build: 'badge' as const,
        params: { page: 7 },
        send: { type: 'OPENED' as const, id: 'list-row' }
      }
    ]
  },
  menuItem: builders
} satisfies ViewSources<Snapshot, PageSources, 'pages', PageEvent, typeof builders>;

/** The text sources, typed with any names as a registry declared apart from its views. */
const wideSources: ViewSources<Snapshot, Record<string, string>, string, PageEvent, RowBuilders> = {
  ...sources,
  slot: { pageText: sources.slot.pageText }
};

function renderView(pages: ReturnType<typeof createPages<PageView>>) {
  return renderActiveView(pages.snapshot, sources, layouts, {
    activate: pages.send,
    context: noBindings
  });
}

/** The interpreter puts only menu items in the menu. */
function render(pages: ReturnType<typeof createPages<PageView>>) {
  return renderView(pages)._unsafeUnwrap().menu.items as MenuItem[];
}

const controllers: Controller[] = [];

afterEach(() => {
  for (const ctl of controllers) ctl._destroy();
  controllers.length = 0;
});

/** Click the item as the menu does. */
function click(item: MenuItem | undefined) {
  const ctl = Controller.createNull();
  controllers.push(ctl);
  item?.action?.(ctl);
}

function firstChild(item: MenuItem | undefined) {
  return item?.children?.[0] as FChildParams | undefined;
}

function segments(item: MenuItem | undefined) {
  return firstChild(item)?.textSegments;
}

function text(item: MenuItem | undefined) {
  return firstChild(item)?.textContent;
}

function pagesWith(items: NonNullable<PageView['menu']>['items']) {
  return createPages<PageView>({ layout: 'plain', menu: { id: 'pages', items } });
}

describe('row builders', () => {
  test('row with no build uses the default builder', () => {
    // arrange
    const pages = pagesWith([
      {
        id: 'details',
        params: { text: { $from: 'pageText' }, detail: 'Details' },
        send: { type: 'OPENED', id: 'details' }
      }
    ]);
    const [item] = render(pages);

    // act
    click(item);

    // assert
    expect(item?.id).toBe('details');
    expect(text(item)).toBe('Page 1: Details');
    expect(pages.snapshot.activated).toBe('details');
  });

  test('named builder gets its params and sends the row event', () => {
    // arrange
    const pages = pagesWith([
      {
        id: 'next',
        build: 'badge',
        params: { page: { $from: 'page' } },
        send: { type: 'NEXT_PAGE' }
      }
    ]);
    const [item] = render(pages);

    // act
    click(item);

    // assert
    expect(item?.id).toBe('next');
    expect(segments(item)).toEqual(pageSegments(1));
    expect(segments(render(pages)[0])).toEqual(pageSegments(2));
  });

  test('row with no send has no action', () => {
    // arrange
    const pages = pagesWith([{ id: 'help', params: { text: 'Help' } }]);

    // act
    const [item] = render(pages);

    // assert
    expect(text(item)).toBe('Help');
    expect(item?.action).toBeUndefined();
  });

  test('a literal with a from field is data, not a source', () => {
    // arrange
    const pages = pagesWith([
      { id: 'message', build: 'message', params: { message: { text: 'Hi', from: 'Alice' } } }
    ]);

    // act
    const [item] = render(pages);

    // assert
    expect(text(item)).toBe('Alice: Hi');
  });

  test('no default builder', () => {
    // arrange
    const registry = { ...wideSources, menuItem: { badge: builders.badge } };
    const pages = createPages<WideView>({
      layout: 'plain',
      menu: { id: 'pages', items: [{ id: 'row', params: { text: 'Row' } }] }
    });

    // act
    const result = renderActiveView(pages.snapshot, registry, wideLayouts, {
      activate: pages.send,
      context: noBindings
    });

    // assert
    expect(result._unsafeUnwrapErr()).toBe('Expected a source for each name');
  });
});

describe('list rows', () => {
  test('list row sends its event', () => {
    // arrange
    const pages = createPages<PageView>({ layout: 'plain', menu: { id: 'pages', $from: 'pages' } });
    const [item] = render(pages);

    // act
    click(item);

    // assert
    expect(item?.id).toBe('list-row');
    expect(segments(item)).toEqual(pageSegments(7));
    expect(pages.snapshot.activated).toBe('list-row');
  });

  test('duplicate ids keep both rows in list order', () => {
    // arrange
    const registry = {
      ...sources,
      menu: {
        pages: () => [
          { id: 'same', params: { text: 'First' } },
          { id: 'same', params: { text: 'Second' } }
        ]
      }
    };
    const pages = createPages<PageView>({ layout: 'plain', menu: { id: 'pages', $from: 'pages' } });

    // act
    const { menu } = renderActiveView(pages.snapshot, registry, layouts, {
      activate: pages.send,
      context: noBindings
    })._unsafeUnwrap();

    // assert
    expect(menu.items).toMatchObject([
      { id: 'same', children: [{ textContent: 'First' }] },
      { id: 'same', children: [{ textContent: 'Second' }] }
    ]);
  });

  test('fixed rows follow list rows and keep their own fields', () => {
    // arrange
    const pages = createPages<PageView>({
      layout: 'plain',
      menu: { id: 'pages', $from: 'pages', items: [{ id: 'list-row', params: { text: 'Fixed' } }] }
    });

    // act
    const items = render(pages);

    // assert
    expect(items.map((item) => item.id)).toEqual(['list-row', 'list-row']);
    expect(segments(items[0])).toEqual(pageSegments(7));
    expect(text(items[1])).toBe('Fixed');
  });
});

describe('fixed row overrides', () => {
  test('params merge by key', () => {
    // arrange
    const pages = createPages<PageView>(
      {
        layout: 'plain',
        menu: {
          id: 'pages',
          items: [
            { id: 'row', params: { text: 'Parent', detail: 'Detail' }, send: { type: 'NEXT_PAGE' } }
          ]
        }
      },
      { menu: { items: [{ id: 'row', params: { text: 'Child' } }] } }
    );
    const [item] = render(pages);

    // act
    click(item);

    // assert
    expect(text(item)).toBe('Child: Detail');
    expect(pages.snapshot.page).toBe(2);
  });

  test('child builder replaces the parent content in place', () => {
    // arrange
    const pages = createPages<PageView>(
      {
        layout: 'plain',
        menu: {
          id: 'pages',
          items: [
            { id: 'row', params: { text: 'Parent' } },
            { id: 'parent-only', params: { text: 'Parent only' } }
          ]
        }
      },
      {
        menu: {
          items: [
            { id: 'child-only', params: { text: 'Child only' } },
            { id: 'row', build: 'badge', params: { page: { $from: 'page' } } }
          ]
        }
      }
    );

    // act
    const items = render(pages);

    // assert
    expect(items.map((item) => item.id)).toEqual(['row', 'parent-only', 'child-only']);
    expect(segments(items[0])).toEqual(pageSegments(1));
  });

  test('another builder drops the earlier params and keeps the send', () => {
    // arrange
    const pages = createPages<PageView>(
      {
        layout: 'plain',
        menu: {
          id: 'pages',
          items: [
            { id: 'row', params: { text: 'Parent', detail: 'Detail' }, send: { type: 'NEXT_PAGE' } }
          ]
        }
      },
      { menu: { items: [{ id: 'row', build: 'badge', params: { page: 3 } }] } },
      // No build: back to the default builder, with none of the parent's params.
      { menu: { items: [{ id: 'row', params: { text: 'Grandchild' } }] } }
    );
    const [item] = render(pages);

    // act
    click(item);

    // assert
    expect(text(item)).toBe('Grandchild');
    expect(pages.snapshot.page).toBe(2);
  });

  test('child send replaces the parent send', () => {
    // arrange
    const pages = createPages<PageView>(
      {
        layout: 'plain',
        menu: {
          id: 'pages',
          items: [
            {
              id: 'row',
              params: { text: 'Parent', detail: 'Detail' },
              send: { type: 'PREVIOUS_PAGE' }
            }
          ]
        }
      },
      { menu: { items: [{ id: 'row', params: { text: 'Child' }, send: { type: 'NEXT_PAGE' } }] } }
    );
    const [item] = render(pages);

    // act
    click(item);

    // assert
    expect(text(item)).toBe('Child: Detail');
    expect(pages.snapshot.page).toBe(2);
  });
});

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
    const view = renderActiveView(pages.snapshot, typedSources, layouts, {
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
    const view = renderActiveView(pages.snapshot, registry, layouts, {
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
    const result = renderActiveView(pages.snapshot, registry, layouts, {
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
    const view = renderActiveView(pages.snapshot, wideSources, wideLayouts, {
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
    const result = renderActiveView(pages.snapshot, wideSources, wideLayouts, {
      activate: pages.send,
      context: noBindings
    });

    // assert
    expect(result._unsafeUnwrapErr()).toBe('Expected a source for each name');
  });
});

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
      slot: { pageText: readable(heading), labelText: readable(label), page: sources.slot.page },
      menu: { pages: readable(rows) }
    } satisfies ViewSources<Snapshot, PageSources, 'pages', PageEvent, typeof builders>;
    const pages = createPages<PageView>({
      layout: 'plain',
      slots: { heading: { $from: 'pageText' } },
      menu: { id: 'pages', $from: 'pages' }
    });
    const render = () =>
      renderActiveView(pages.snapshot, mixed, layouts, {
        activate: pages.send,
        context: noBindings
      })._unsafeUnwrap();
    return { heading, rows, label, mixed, pages, render };
  }

  test('each source is read by its own mark', () => {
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

  test('subscriptions are the marked sources only', () => {
    // arrange
    const { heading, rows, label, mixed } = mixedPages();

    // act
    const subscriptions = sourceSubscriptions(mixed);

    // assert
    expect(subscriptions).toEqual([heading, label, rows]);
  });

  // A callable object with get and subscribe looks like both kinds; only the mark counts.
  const both = Object.assign(() => 'Called', { get: () => 'Got', subscribe: () => () => {} });

  test.each([
    ['unmarked callable is called and not subscribed', both, 'Called', []],
    ['marked callable is read with get and subscribed', readable(both), 'Got', [both]]
  ])('%s', (_, pageText, title, subscribed) => {
    // arrange
    const registry = { ...sources, slot: { ...sources.slot, pageText } };
    const pages = createPages<PageView>({
      layout: 'plain',
      slots: { heading: { $from: 'pageText' } },
      menu: { id: 'pages' }
    });

    // act
    const view = renderActiveView(pages.snapshot, registry, layouts, {
      activate: pages.send,
      context: noBindings
    });

    // assert
    expect(view._unsafeUnwrap().layout.params).toEqual({ menuTitle: title });
    expect(sourceSubscriptions(registry)).toEqual(subscribed);
  });

  test('an unmarked object with subscribe is not subscribed', () => {
    // arrange
    const registry = { slot: {}, menu: { odd: { subscribe: true } } };

    // act
    const subscriptions = sourceSubscriptions(registry);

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
      { ...sources, slot: { ...sources.slot, pageText: readable(throwing) } },
      { menu: { id: 'pages' }, slots: { heading: { $from: 'pageText' } } }
    ],
    [
      'readable list',
      { ...sources, menu: { pages: readable(throwing) } },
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
    const result = renderActiveView(pages.snapshot, registry, layouts, {
      activate: pages.send,
      context: noBindings
    });

    // assert
    expect(result._unsafeUnwrapErr()).toBe('Expected each source to read without an error');
  });

  test('layout params that throw give the read error on render and on a values read', () => {
    // arrange
    const heading = cell('First');
    const registry = { ...sources, slot: { ...sources.slot, pageText: readable(heading) } };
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
      renderActiveView(pages.snapshot, registry, throwingLayouts, {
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
    Object.defineProperty(slot, 'pageText', { value: readable(cell('Hidden')), enumerable: false });
    const registry = { ...sources, slot } as typeof sources;
    const pages = createPages<PageView>({
      layout: 'plain',
      slots: { heading: { $from: 'pageText' } },
      menu: { id: 'pages' }
    });

    // act
    const result = renderActiveView(pages.snapshot, registry, layouts, {
      activate: pages.send,
      context: noBindings
    });

    // assert
    expect(result._unsafeUnwrapErr()).toBe('Expected a source for each name');
    expect(sourceSubscriptions(registry)).toEqual([]);
  });

  test('a mark around a source with no get or subscribe is not subscribed', () => {
    // arrange
    const registry = {
      slot: { unused: readable({} as never) },
      menu: { fake: { kind: 'readable' } }
    };

    // act
    const subscriptions = sourceSubscriptions(registry);

    // assert
    expect(subscriptions).toEqual([]);
  });
});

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
      slot: { ...sources.slot, labelText: readable(source) },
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
      renderActiveView(snapshot, registry, layouts, {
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
    const view = renderActiveView(pages.snapshot, registry, layouts, {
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
    typeof renderActiveView<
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
    return renderActiveView(pages.snapshot, content as Content, wideLayouts, {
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

  const marked = readable(cell('Marked'));

  test.each([
    ['no slot', { menu: { pages: marked } }, [marked.source]],
    ['no menu', { slot: { pageText: marked } }, [marked.source]],
    ['neither', { menuItem: builders }, []]
  ])('%s: subscriptions', (_, registry, subscribed) => {
    // act
    const subscriptions = sourceSubscriptions(registry);

    // assert
    expect(subscriptions).toEqual(subscribed);
  });
});
