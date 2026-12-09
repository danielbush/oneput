import { slot } from '../../model/Slot.js';
import { viewLayout, type LayoutSlots } from '../../model/ViewLayout.js';
import type { ViewDef, ViewFooter } from '../../model/ViewDef.js';
import {
  component,
  type Layouts,
  type Rows,
  type Sources,
  type PlainView,
  footer
} from './viewTypes.js';

// @ts-expect-error 'gone' is not a registered layout.
const unknownLayout: PlainView = { layout: 'gone' };
const wrongSlot: PlainView = {
  layout: 'plain',
  // @ts-expect-error 'plain' does not declare 'note'.
  slots: { note: 'Note' }
};
const unknownSlot: PlainView = {
  // @ts-expect-error No registered layout declares 'missing'.
  slots: { missing: 'Text' }
};
const unknownSource: PlainView = {
  layout: 'plain',
  // @ts-expect-error 'gone' is not a source.
  slots: { heading: { $from: 'gone' } }
};

// A slot source may give undefined, to leave the slot to the layout as a literal undefined does.
const maybeSlot: ViewDef<Sources & { maybe: string | undefined }, never, never, Rows, Layouts> = {
  layout: 'plain',
  slots: { heading: { $from: 'maybe' } }
};
const maybeInherited: ViewDef<
  Sources & { maybe: string | undefined },
  never,
  never,
  Rows,
  Layouts
> = { slots: { heading: { $from: 'maybe' } } };
// Slot types: a literal or a source must fit the type that the slot declares.
const typedValues: PlainView[] = [
  { layout: 'typed', slots: { busy: true, footer } },
  { layout: 'typed', slots: { busy: { $from: 'flag' }, footer: { $from: 'footer' } } },
  { layout: 'plain', slots: { heading: { $from: 'known' } } },
  // A view that does not name a layout fills a typed slot of a registered layout.
  { slots: { busy: false } }
];
const wrongLiteral: PlainView = {
  layout: 'typed',
  // @ts-expect-error 'busy' takes a boolean, not text.
  slots: { busy: 'yes' }
};
const textForBuilder: PlainView = {
  layout: 'typed',
  // @ts-expect-error 'footer' takes a builder, not text.
  slots: { footer: 'Footer' }
};
const flagForText: PlainView = {
  layout: 'plain',
  // @ts-expect-error 'heading' takes text, not a boolean.
  slots: { heading: true }
};
const textSourceForFlag: PlainView = {
  layout: 'typed',
  // @ts-expect-error 'known' gives text; 'busy' takes a boolean.
  slots: { busy: { $from: 'known' } }
};
const flagSourceForText: PlainView = {
  layout: 'plain',
  // @ts-expect-error 'flag' gives a boolean; 'heading' takes text.
  slots: { heading: { $from: 'flag' } }
};
const inheritedWrongLiteral: PlainView = {
  // @ts-expect-error No registered layout has a text 'busy' slot.
  slots: { busy: 'yes' }
};

// The shared layout params: a literal or a source of the param's type.
const sharedParams: PlainView = {
  params: { menuTitle: { $from: 'known' }, busy: { $from: 'flag' } }
};
// @ts-expect-error 'busy' takes a boolean, not text.
const textBusy: PlainView = { params: { busy: 'yes' } };
// @ts-expect-error 'flag' gives a boolean; 'menuTitle' takes text.
const flagTitle: PlainView = { params: { menuTitle: { $from: 'flag' } } };
// @ts-expect-error An affordance is a function, so it is not a view param.
const affordance: PlainView = { params: { inputSend: { run: () => {} } } };

// Actions and the send control give an event of the view, not a function.
type SaveView = ViewDef<Sources, never, { type: 'SAVE' }, Rows, Layouts>;
const eventControls: SaveView = {
  actions: {
    SAVE: { send: { type: 'SAVE' }, binding: { bindings: ['$mod+s'], description: 'S' } }
  },
  inputSend: { send: { type: 'SAVE' } },
  inputValue: { $from: 'known' }
};
// @ts-expect-error 'OTHER' is not an event of the view.
const otherAction: SaveView = { actions: { SAVE: { send: { type: 'OTHER' } } } };
// @ts-expect-error The send control gives an event, not a function.
const sendFunction: SaveView = { inputSend: { run: () => {} } };
// @ts-expect-error 'flag' gives a boolean; the input value is text.
const flagInputValue: SaveView = { inputValue: { $from: 'flag' } };

// The menu footer names a footer source of the view's events, or `false` to clear it.
type FooterView = ViewDef<
  Sources & { saveFooter: ViewFooter<{ type: 'SAVE' }> },
  never,
  { type: 'SAVE' },
  Rows,
  Layouts
>;
const menuFooters: FooterView[] = [
  { menu: { footer: { $from: 'saveFooter' } } },
  { menu: { footer: false } }
];
// @ts-expect-error 'known' gives text, not a footer.
const textFooter: FooterView = { menu: { footer: { $from: 'known' } } };
// @ts-expect-error Inline footer functions are not allowed in machine config; use `{ $from }`.
const inlineFooter: FooterView = { menu: { footer: () => ({ id: 'f', type: 'hflex' }) } };
type OtherEventFooterView = ViewDef<
  Sources & { saveFooter: ViewFooter<{ type: 'SAVE' }> },
  never,
  { type: 'OTHER' },
  Rows,
  Layouts
>;
// @ts-expect-error 'saveFooter' sends SAVE, which a view of OTHER cannot take.
const footerOfOtherEvents: OtherEventFooterView = { menu: { footer: { $from: 'saveFooter' } } };

// An action with no event declines, so its key does what the browser does.
const declined: SaveView = { actions: { DO_ACTION: {} } };
// Focus intent is a literal: the input is focused or blurred, and the menu names a row ID.
const focusIntent: SaveView = { inputFocus: 'blurred', menu: { focusItem: 'row' } };
// @ts-expect-error The input focus is 'focused' or 'blurred', not a boolean.
const booleanFocus: SaveView = { inputFocus: true };
// @ts-expect-error The input focus is a literal, not a source.
const sourceFocus: SaveView = { inputFocus: { $from: 'known' } };

// A literal cannot carry a '$from' key, not even an optional one: it would read as a source.
type Tagged = { label: string; $from?: string };
const taggedLayouts = {
  tagged: viewLayout({
    slots: { tag: slot<Tagged>() },
    create: component,
    params: () => ({})
  })
};
const taggedLiteral: ViewDef<Sources, never, never, Rows, LayoutSlots<typeof taggedLayouts>> = {
  layout: 'tagged',
  // @ts-expect-error A literal with '$from' would read as a source name.
  slots: { tag: { label: 'Tag', $from: 'known' } }
};

// @ts-expect-error 'flag' gives a boolean, not a placeholder.
const flagPlaceholder: PlainView = { placeholder: { $from: 'flag' } };

const inherited: PlainView = { slots: { note: { $from: 'known' } } };
// @ts-expect-error A layout with no slots takes none.
const emptySlot: PlainView = { layout: 'empty', slots: { heading: 'Text' } };

// Two layouts declare 'heading' with different types.
const clashLayouts = {
  text: viewLayout({
    slots: { heading: slot<string>() },
    create: component,
    params: ({ heading }) => ({ menuTitle: heading })
  }),
  count: viewLayout({
    slots: { heading: slot<number>(), note: slot<string>() },
    create: component,
    params: ({ heading }) => ({ menuTitle: String(heading) })
  })
};
type ClashView = ViewDef<Sources, never, never, Rows, LayoutSlots<typeof clashLayouts>>;
const clashNamed: ClashView[] = [
  { layout: 'count', slots: { heading: 42 } },
  { layout: 'text', slots: { heading: 'Text' } },
  // A slot that one layout declares takes that layout's type.
  { slots: { note: 'Note' } }
];
// @ts-expect-error 'heading' is text in 'text': a view with no layout must fit every layout that declares it.
const clashNumber: ClashView = { slots: { heading: 42 } };
// @ts-expect-error 'heading' is a number in 'count'.
const clashText: ClashView = { slots: { heading: 'Text' } };
// Overlapping types: 'heading' is text or a number in one layout and text in the other.
const overlapLayouts = {
  either: viewLayout({
    slots: { heading: slot<string | number>() },
    create: component,
    params: ({ heading }) => ({ menuTitle: String(heading) })
  }),
  text: viewLayout({
    slots: { heading: slot<string>() },
    create: component,
    params: ({ heading }) => ({ menuTitle: heading })
  })
};
type OverlapView = ViewDef<Sources, never, never, Rows, LayoutSlots<typeof overlapLayouts>>;
// Text fits both, so a view with no layout can give it.
const overlapText: OverlapView = { slots: { heading: 'Text' } };
// @ts-expect-error A number fits 'either' but not 'text'.
const overlapNumber: OverlapView = { slots: { heading: 42 } };
// A view that does not name a layout fills a slot of the layout its parent names.
const inheritedLiteral: PlainView = { slots: { heading: 'A' } };

// @ts-expect-error A view's input is Oneput's InputKind; there is no 'filter' kind.
const filterInput: PlainView = { params: { input: { kind: 'filter' } } };
// @ts-expect-error Only a textarea has rows.
const textRows: PlainView = { params: { input: { kind: 'text', rows: 3 } } };
// @ts-expect-error The input param is Oneput's InputKind, which has no placeholder.
const inputPlaceholder: PlainView = { params: { input: { kind: 'text', placeholder: 'Type' } } };
const textarea: PlainView = {
  params: { input: { kind: 'textarea', rows: 3 } },
  placeholder: { $from: 'known' }
};

void [
  menuFooters,
  textFooter,
  footerOfOtherEvents,
  unknownLayout,
  wrongSlot,
  unknownSlot,
  unknownSource,
  maybeSlot,
  maybeInherited,
  typedValues,
  wrongLiteral,
  textForBuilder,
  flagForText,
  textSourceForFlag,
  flagSourceForText,
  inheritedWrongLiteral,
  sharedParams,
  textBusy,
  flagTitle,
  affordance,
  eventControls,
  otherAction,
  sendFunction,
  flagInputValue,
  declined,
  focusIntent,
  booleanFocus,
  sourceFocus,
  taggedLiteral,
  flagPlaceholder,
  inherited,
  emptySlot,
  clashNamed,
  clashNumber,
  clashText,
  overlapText,
  overlapNumber,
  inheritedLiteral,
  filterInput,
  textRows,
  inputPlaceholder,
  textarea
];
