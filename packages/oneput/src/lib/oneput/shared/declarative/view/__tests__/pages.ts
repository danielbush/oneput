/** The pages fixture: layouts, row builders, sources and an actor for the view tests. */
import { Controller } from '../../../../controllers/controller.js';
import { menuItem, type FlexChildBuilder } from '../../../../lib/builder.js';
import type {
  AppLayoutParams,
  FChildParams,
  InputKind,
  MenuItem,
  UILayout
} from '../../../../types.js';
import { slot } from '../../model/Slot.js';
import { rowBuilder, type RowBuilders, type RowParams } from '../../model/RowBuilder.js';
import { viewLayout, type LayoutSlots, type ViewLayouts } from '../../model/ViewLayout.js';
import type { ViewDef } from '../../model/ViewDef.js';
import type { ViewContext, ViewSources } from '../../model/ViewSources.js';
import { resolveView } from '../resolveView.js';

/** A context with no key for any action. */
export const noBindings: ViewContext = { bindingOf: () => undefined };

/** A layout component. These tests do not show it. */
export function component(_ctl: Controller, _params: AppLayoutParams): UILayout {
  return { configure: () => {} };
}

/** Content that a layout builds in place. */
export type Footer = (b: FlexChildBuilder) => FChildParams;
export type TypedParams = AppLayoutParams & { busy?: boolean; footer?: Footer };

/** Test-only layouts: `resolveView` knows no layout of its own. */
export const layouts = {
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

export type Layouts = LayoutSlots<typeof layouts>;

export function pageSegments(page: number) {
  return [{ text: 'Page ' }, { text: String(page), emphasis: true }];
}

/** Test-only row builders: `resolveView` knows no row of its own. */
export const builders = {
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

export type PageEvent =
  | { type: 'NEXT_PAGE' }
  | { type: 'PREVIOUS_PAGE' }
  | { type: 'OPENED'; id: string };
export type PageSources = { pageText: string; labelText: string; page: number };
export type Rows = RowParams<typeof builders>;
export type PageView = ViewDef<PageSources, 'pages', PageEvent, Rows, Layouts>;
export type TypedSources = PageSources & { laterPage: boolean; footer: Footer };
export type TypedView = ViewDef<TypedSources, never, never, Rows, Layouts>;
export type MaybeView = ViewDef<
  PageSources & { maybeNote: string | undefined },
  'pages',
  PageEvent,
  Rows,
  Layouts
>;
export type InputView = ViewDef<
  PageSources & { noInput: InputKind | undefined },
  'pages',
  PageEvent,
  Rows,
  Layouts
>;
/** A view type that a machine declares apart from its sources: any name type-checks. */
export type WideView = ViewDef<
  Record<string, string>,
  string,
  PageEvent,
  Record<string, Record<string, string>>,
  Record<string, Record<string, string>>
>;

/** The same layouts, typed with any names as a registry declared apart from its views. */
export const wideLayouts: ViewLayouts = layouts;

/**
 * An actor whose events change its page and its last activated row.
 * Its active states are nested: each view is the child of the one before.
 */
export function createPages<View extends PageView | WideView | TypedView | InputView | MaybeView>(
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

export type Snapshot = { page: number };

export const sources = {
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
export const wideSources: ViewSources<
  Snapshot,
  Record<string, string>,
  string,
  PageEvent,
  RowBuilders
> = {
  ...sources,
  slot: { pageText: sources.slot.pageText }
};

export function renderView(pages: ReturnType<typeof createPages<PageView>>) {
  return resolveView(pages.snapshot, sources, layouts, {
    activate: pages.send,
    context: noBindings
  });
}

/** `resolveView` puts only menu items in the menu. */
export function render(pages: ReturnType<typeof createPages<PageView>>) {
  return renderView(pages)._unsafeUnwrap().menu.items as MenuItem[];
}

/** Click the item as the menu does. */
export function click(item: MenuItem | undefined) {
  const ctl = Controller.createNull();
  item?.action?.(ctl);
  ctl._destroy();
}

export function firstChild(item: MenuItem | undefined) {
  return item?.children?.[0] as FChildParams | undefined;
}

export function segments(item: MenuItem | undefined) {
  return firstChild(item)?.textSegments;
}

export function text(item: MenuItem | undefined) {
  return firstChild(item)?.textContent;
}

export function pagesWith(items: NonNullable<PageView['menu']>['items']) {
  return createPages<PageView>({ layout: 'plain', menu: { id: 'pages', items } });
}
