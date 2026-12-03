/** Layouts, row builders and sources for the compile-time view checks. */
import type { Controller } from '../../../../controllers/controller.js';
import { menuItem, type FlexChildBuilder } from '../../../../lib/builder.js';
import type { AppLayoutParams, FChildParams, UILayout } from '../../../../types.js';
import { slot } from '../../model/Slot.js';
import { rowBuilder, type RowParams } from '../../model/RowBuilder.js';
import { viewLayout, type LayoutSlots } from '../../model/ViewLayout.js';
import type { ViewDef } from '../../model/ViewDef.js';
import { infoRow } from '../../infoRow.js';
import { standardRow } from '../../standardRow.js';

export declare function component<Params extends AppLayoutParams>(
  ctl: Controller,
  params: Params
): UILayout<Params>;

export type BannerParams = AppLayoutParams & { banner?: string };
/** Content that a layout builds in place. */
export type Footer = (b: FlexChildBuilder) => FChildParams;
export type TypedParams = AppLayoutParams & { busy?: boolean; footer?: Footer };

export const layouts = {
  plain: viewLayout({
    slots: { heading: slot<string>() },
    create: component,
    params: ({ heading }) => ({ menuTitle: heading })
  }),
  other: viewLayout({
    slots: { note: slot<string>() },
    create: component,
    params: ({ note }) => ({ menuTitle: note })
  }),
  // Params typed against its own component: custom fields only.
  banner: viewLayout({
    slots: { banner: slot<string>() },
    create: (ctl, params: BannerParams) => component(ctl, params),
    params: ({ banner }): BannerParams => ({ banner })
  }),
  // Slots that are not text: the layout decides how to show them.
  typed: viewLayout({
    slots: { busy: slot<boolean>(), footer: slot<Footer>() },
    create: (ctl, params: TypedParams) => component(ctl, params),
    params: ({ busy, footer }): TypedParams => ({ busy, footer })
  }),
  empty: viewLayout({ slots: {}, create: component, params: () => ({}) })
};
export type Layouts = LayoutSlots<typeof layouts>;

/** A row builder whose params are not text. */
export const counter = rowBuilder({
  params: { count: slot<number>(), done: slot<boolean | undefined>() },
  build: ({ id, params: { count, done } }, activate) =>
    menuItem({
      id,
      action: activate,
      children: (b) => [b.fchild({ textContent: `${count} ${done}` })]
    })
});
export const builders = { default: standardRow, info: infoRow, counter };
export type Rows = RowParams<typeof builders>;
export type Sources = { known: string; flag: boolean; footer: Footer; total: number };
export type PlainView = ViewDef<Sources, never, never, Rows, Layouts>;
/** A view whose registry has no `default` builder. */
export type NoDefaultView = ViewDef<Sources, never, never, Omit<Rows, 'default'>, Layouts>;

export declare const footer: Footer;

export type Snapshot = { busy: boolean };
export const registry = {
  slot: {
    known: () => 'Known',
    flag: ({ busy }: Snapshot) => busy,
    footer: () => footer,
    total: () => 3
  },
  menu: {},
  menuItem: builders
};
export const noRegistries = { menuItem: builders };
