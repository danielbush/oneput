import type { ViewFor } from '../../model/ViewDef.js';
import type { SourceTypes, ViewContext, ViewSources } from '../../model/ViewSources.js';
import { gatherReadables } from '../gatherReadables.js';
import {
  layouts,
  builders,
  type Sources,
  footer,
  type Snapshot,
  registry,
  noRegistries
} from './viewTypes.js';

// A registry gives the source types of its views.
const registryTypes: Sources = {} as SourceTypes<typeof registry.slot>;
// A source that reads the context gives its value type, as one that reads only the snapshot does.
const contextTypes: { key: string | undefined; known: string } = {} as SourceTypes<{
  key: (snapshot: Snapshot, context: ViewContext) => string | undefined;
  known: () => string;
}>;
// @ts-expect-error The context source gives text, not a number.
const contextNumber: { key: number } = {} as SourceTypes<{
  key: (snapshot: Snapshot, context: ViewContext) => string;
}>;
// A callable that also has `get` is read by its call, as at runtime.
const callableTypes: { key: string } = {} as SourceTypes<{
  key: (() => string) & { get: () => boolean; subscribe: () => () => void };
}>;
// @ts-expect-error The callable gives text, not the boolean of its `get`.
const callableBoolean: { key: boolean } = {} as SourceTypes<{
  key: (() => string) & { get: () => boolean; subscribe: () => () => void };
}>;
const wrongSource: ViewSources<Snapshot, Sources, never> = {
  // @ts-expect-error The 'flag' source must give a boolean.
  slot: { known: () => 'Known', flag: () => 'yes', footer: () => footer, total: () => 3 },
  menu: {},
  menuItem: {}
};
// List rows are rows of the same builders.
const listSources: ViewSources<Snapshot, Sources, 'rows', never, typeof builders> = {
  ...registry,
  menu: {
    rows: () => [
      { id: 'a', params: { text: 'A' } },
      { id: 'b', build: 'counter', params: { count: 1 } }
    ]
  }
};
const wrongListRow: ViewSources<Snapshot, Sources, 'rows', never, typeof builders> = {
  ...registry,
  // @ts-expect-error 'count' takes a number, not text.
  menu: { rows: () => [{ id: 'b', build: 'counter', params: { count: 'one' } }] }
};

// Content can omit `slot`, `menu` or both. An omitted registry has no names.
const noMenu = { slot: registry.slot, menuItem: builders };
const noSlot = {
  menu: { rows: () => [{ id: 'a', params: { text: 'A' } }] },
  menuItem: builders
};

const noMenuView: ViewFor<typeof noMenu, typeof layouts> = {
  placeholder: { $from: 'known' }
};
const noMenuList: ViewFor<typeof noMenu, typeof layouts> = {
  // @ts-expect-error With no 'menu' registry, there is no list to name.
  menu: { $from: 'anything' }
};
const noSlotView: ViewFor<typeof noSlot, typeof layouts> = { menu: { $from: 'rows' } };
const noSlotName: ViewFor<typeof noSlot, typeof layouts> = {
  // @ts-expect-error With no 'slot' registry, there is no source to name.
  placeholder: { $from: 'anything' }
};
const noRegistriesView: ViewFor<typeof noRegistries, typeof layouts> = {
  placeholder: 'Type',
  menu: { items: [{ id: 'row', params: { text: 'Row' } }] }
};
const noRegistriesList: ViewFor<typeof noRegistries, typeof layouts> = {
  // @ts-expect-error With no 'menu' registry, there is no list to name.
  menu: { $from: 'anything' }
};
const noRegistriesName: ViewFor<typeof noRegistries, typeof layouts> = {
  // @ts-expect-error With no 'slot' registry, there is no source to name.
  placeholder: { $from: 'anything' }
};

// A registry is required when its type declares names.
// @ts-expect-error 'known' is a slot name, thus 'slot' is required.
const namedSlotOmitted: ViewSources<Snapshot, { known: string }, never, never, typeof builders> = {
  menuItem: builders
};
// @ts-expect-error 'rows' is a list name, thus 'menu' is required.
const namedListOmitted: ViewSources<
  Snapshot,
  Record<never, never>,
  'rows',
  never,
  typeof builders
> = { menuItem: builders };
const noNamesOmitted: ViewSources<Snapshot, Record<never, never>, never, never, typeof builders> = {
  menuItem: builders
};
// Content with no registry can be given to `gatherReadables`.
gatherReadables(noRegistries);

void [
  registryTypes,
  contextTypes,
  contextNumber,
  callableTypes,
  callableBoolean,
  wrongSource,
  listSources,
  wrongListRow,
  noMenuView,
  noMenuList,
  noSlotView,
  noSlotName,
  noRegistriesView,
  noRegistriesList,
  noRegistriesName,
  namedSlotOmitted,
  namedListOmitted,
  noNamesOmitted
];
