import { menuItem } from '../../../../lib/builder.js';
import type { MaybePull } from '../../../../lib/pull.js';
import { live, slot } from '../../model/Slot.js';
import { rowBuilder, type RowParams } from '../../model/RowBuilder.js';
import type { ViewDef, ViewFor } from '../../model/ViewDef.js';
import { readable } from '../../model/Readable.js';
import {
  layouts,
  type Sources,
  type PlainView,
  type NoDefaultView,
  registry
} from './viewTypes.js';

const missing: PlainView = {
  // @ts-expect-error 'missing' is not a builder name.
  menu: { items: [{ id: 'row', build: 'missing' }] }
};
const otherParam: PlainView = {
  // @ts-expect-error 'counter' does not declare 'text'.
  menu: { items: [{ id: 'row', build: 'counter', params: { text: 'Standard' } }] }
};
const unknownParam: PlainView = {
  // @ts-expect-error The default builder does not declare 'colour'.
  menu: { items: [{ id: 'row', text: 'Row', colour: 'red' }] }
};
const otherBuilderParam: PlainView = {
  // @ts-expect-error The default builder does not declare 'count'; 'counter' does.
  menu: { items: [{ id: 'row', params: { text: 'Row', count: 1 } }] }
};
const noDefault: NoDefaultView = {
  // @ts-expect-error With no 'default' builder, each row names a builder.
  menu: { items: [{ id: 'row', params: { text: 'Row' } }] }
};

// Row params: a literal or a source must fit the type that the param declares.
const typedRows: PlainView = {
  menu: {
    items: [
      {
        id: 'a',
        params: { text: 'A', detail: { $from: 'known' } },
        send: undefined
      },
      { id: 'b', build: 'counter', params: { count: 2, done: { $from: 'flag' } } },
      { id: 'c', build: 'counter', params: { count: { $from: 'total' } } },
      { id: 'd', build: 'default', params: { text: 'D' } },
      { id: 'e', build: 'info', params: { text: 'Info' } }
    ]
  }
};
const activateField: PlainView = {
  // @ts-expect-error A row activates only with send.
  menu: { items: [{ id: 'row', params: { text: 'Row' }, activate: true }] }
};
// A param is required unless its type allows undefined.
const missingParam: PlainView = {
  // @ts-expect-error 'counter' requires 'count'.
  menu: { items: [{ id: 'row', build: 'counter', params: { done: true } }] }
};
const noParams: PlainView = {
  // @ts-expect-error 'counter' requires 'count', so the row has params.
  menu: { items: [{ id: 'row', build: 'counter' }] }
};
const missingDefaultParam: PlainView = {
  // @ts-expect-error The default builder requires 'text'.
  menu: { items: [{ id: 'row', params: { detail: 'Detail' } }] }
};
// A builder gets each required param with its own type, and an optional one maybe undefined.
rowBuilder({
  params: { text: slot<string>(), note: slot<string | undefined>() },
  build: ({ id, params }) => {
    const text: string = params.text;
    // @ts-expect-error 'note' allows undefined.
    const note: string = params.note;
    return menuItem({ id, attr: { title: `${text} ${note}` } });
  }
});
const wrongParamLiteral: PlainView = {
  // @ts-expect-error 'count' takes a number, not text.
  menu: { items: [{ id: 'row', build: 'counter', params: { count: 'two' } }] }
};
const wrongParamSource: PlainView = {
  // @ts-expect-error 'known' gives text; 'done' takes a boolean.
  menu: { items: [{ id: 'row', build: 'counter', params: { count: 1, done: { $from: 'known' } } }] }
};
const unknownParamSource: PlainView = {
  // @ts-expect-error 'gone' is not a source.
  menu: { items: [{ id: 'row', params: { text: { $from: 'gone' } } }] }
};

// The params are apart from the row's own fields, so a param can take any of their names.
const rowFieldParams = rowBuilder({
  params: { id: slot<string>(), send: slot<string>() },
  build: ({ id, params }) => menuItem({ id, attr: { title: `${params.id} ${params.send}` } })
});
rowBuilder({
  // @ts-expect-error A param name from Object.prototype would clash with the inherited member.
  params: { toString: slot<string>() },
  build: ({ id }) => menuItem({ id })
});

// A literal with a 'from' field is data.
const messageRow = rowBuilder({
  params: { message: slot<{ text: string; from?: string }>() },
  build: ({ id, params }) => menuItem({ id, attr: { title: params.message.text } })
});
const fromData: ViewDef<Sources, never, never, RowParams<{ message: typeof messageRow }>> = {
  menu: {
    items: [{ id: 'm', build: 'message', params: { message: { text: 'Hi', from: 'Alice' } } }]
  }
};

// Text params and the placeholder take only sources that give text.
const flagRowText: PlainView = {
  // @ts-expect-error 'flag' gives a boolean, not row text.
  menu: { items: [{ id: 'row', params: { text: { $from: 'flag' } } }] }
};
const builderRowDetail: PlainView = {
  // @ts-expect-error 'footer' gives a builder, not row detail.
  menu: { items: [{ id: 'row', params: { text: 'Row', detail: { $from: 'footer' } } }] }
};

const textRow: PlainView = {
  menu: { items: [{ id: 'row', params: { text: { $from: 'known' }, detail: 'Detail' } }] }
};

// A view fills a live param as it fills a slot param; its builder gets a MaybePull.
const liveRow = rowBuilder({
  params: { on: live<boolean>(), note: live<string | undefined>(), label: slot<string>() },
  build: ({ id, params }) => {
    const on: MaybePull<boolean> = params.on;
    const note: MaybePull<string | undefined> = params.note;
    const label: string = params.label;
    // @ts-expect-error 'on' can be a Pull.
    const plainOn: boolean = params.on;
    // @ts-expect-error 'note' allows undefined.
    const definedNote: MaybePull<string> = params.note;
    void [on, note, plainOn, definedNote];
    return menuItem({ id, attr: { title: label } });
  }
});
const liveContent = {
  slot: {
    flag: readable<boolean>({ get: () => true, subscribe: () => () => {} }),
    known: () => 'Known'
  },
  menuItem: { live: liveRow }
};
type LiveView = ViewFor<typeof liveContent, typeof layouts>;
type LiveRows = RowParams<typeof liveContent.menuItem>;
const liveParamTypes: LiveRows['live'] = { on: true, note: undefined, label: 'Label' };
// @ts-expect-error A view gives a plain value or a source name, not a Pull.
const livePullParam: LiveRows['live']['on'] = { get: () => true };
const liveRows: LiveView = {
  menu: {
    items: [
      { id: 'a', build: 'live', params: { on: { $from: 'flag' }, label: 'A' } },
      { id: 'b', build: 'live', params: { on: false, note: { $from: 'known' }, label: 'B' } }
    ]
  }
};
const wrongLiveLiteral: LiveView = {
  // @ts-expect-error 'on' takes a boolean, not text.
  menu: { items: [{ id: 'row', build: 'live', params: { on: 'yes', label: 'A' } }] }
};
const wrongLiveSource: LiveView = {
  // @ts-expect-error 'known' gives text; 'on' takes a boolean.
  menu: { items: [{ id: 'row', build: 'live', params: { on: { $from: 'known' }, label: 'A' } }] }
};
const unknownLiveSource: LiveView = {
  // @ts-expect-error 'gone' is not a source.
  menu: { items: [{ id: 'row', build: 'live', params: { on: { $from: 'gone' }, label: 'A' } }] }
};
const missingLive: LiveView = {
  // @ts-expect-error 'live' requires 'on'.
  menu: { items: [{ id: 'row', build: 'live', params: { label: 'A' } }] }
};

// ViewFor gives the same view type from the content and the layouts.
const viewFor: ViewFor<typeof registry, typeof layouts>[] = [textRow, typedRows];
const fromViewFor: PlainView = {} as ViewFor<typeof registry, typeof layouts>;

void [
  missing,
  otherParam,
  unknownParam,
  otherBuilderParam,
  noDefault,
  activateField,
  missingParam,
  noParams,
  missingDefaultParam,
  wrongParamLiteral,
  wrongParamSource,
  unknownParamSource,
  rowFieldParams,
  fromData,
  flagRowText,
  builderRowDetail,
  liveParamTypes,
  livePullParam,
  liveRows,
  wrongLiveLiteral,
  wrongLiveSource,
  unknownLiveSource,
  missingLive,
  viewFor,
  fromViewFor
];
