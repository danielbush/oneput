# concepts and vocabulary

## actions and action providers (PROVIDER) and PROVIDER_PATTERN

- PROVIDER
  - an ActionProvider or thing that implements the AppActionProvider interface

- PROVIDER_PATTERN
  - the key idea is that we collate actions that we want to expose in oneput in
    one place, define what bindings they have and whether they have a menu item
    and what that menu item looks like.
  - `ActionProviderEntry` type represents action, bindings and menu item; conditionals could be defined here eg canShowMenuItem
  - The provider's role is a collator; if you start mixing state and
    implementation logic into it directly, you run the risk of creating less clear
    code. Consider injecting an adapter that exposes the actions and conditions
    without leaking the business logic for them.
  - The provider does not own AppObject lifecycle stuff like menu id, focus
    behavior, layout title, prompt, or child mode setup.
  - Helps to declutter `.menu` and `.actions` in the AppObject
  - To specify whether the menu is available
    - `ActionProviderEntry` defines `canShowMenuItem`
  - TBD: specify whether actions are available
  - see `OneputActionProvider` and `JsedActionProvider` as examples

### PROVIDER_WHEN - When to add a PROVIDER / use the PROVIDER_PATTERN

An app that uses Oneput has up to three parts. Start with two, and add the
third only when you need it.

1. **Model**: the app logic. Plain TS that does not know about Oneput. It holds
   the state and the rules, such as "can we insert now?". Test it with
   nullables, without Oneput.
2. **AppObject**: the UI adapter over the model. It knows about the app logic,
   because it holds the model and calls it. But it does not contain the rules.
   It turns model state into menu, layout and actions, and it turns user events
   into model calls.
3. **PROVIDER** (optional): collates the actions. For each action it declares
   the binding, the menu row and the predicates (`canShowMenuItem`). It takes
   the model and points to it. It does not hold rules or state.

Predicates such as `canShowMenuItem` are pointers into the model, for example
`() => editor.isEditing()`. The same applies to `action`. A predicate never holds
the rule itself. Thus a PROVIDER stays a collator, even when an action has
conditions.

Add a PROVIDER when one or more of these is true:

- There are many actions, and they make `AppObject.actions` and `menu()` hard
  to read.
- Each action appears in more than one form: a key binding, a menu row, and a
  condition for when to show it.
- More than one AppObject or mode shows a different subset of the same actions
  (`filter()`).

Example where a PROVIDER is justified: `JsedActionProvider`. It has about 50
editor actions. Most of them have a key binding and a menu row, and many show
only in some states (`canShowMenuItem: () => editor.isEditing()`). The model is
`Editor`, and the provider only points into it ("the ui shouldn't decide
anything for the editor"). `JsedUI` then builds its menu as a list of action
ids: `provider.getMenuItems([JsedAction.UNDO, JsedAction.REDO])`.

Example where a PROVIDER is not justified: `KatexDemo.ts` (apps/oneput-demo).
It has two actions and one AppObject, so `AppObject.actions` is enough. It
still models each thing it exposes to Oneput as an action:

- `TOGGLE_DISPLAY_MODE`, with its own binding.
- `OneputAction.SUBMIT`, with no binding. An app action with a default action's
  id replaces what that default does while the app runs, and keeps the default
  binding. So a rebind still works, and the placeholder still shows the key.
  The Send button runs the same action.

It still has a model and an AppObject, in one file because the demo is small:

- `KatexFormula` (model) compiles the source, knows if it is valid, decides
  `canInsert`, and inserts the formula (block or inline). Inserting is app
  logic, so it is in the model. `insert()` checks `canInsert` itself, so no
  caller can skip the check. Its state is one Svelte store (plain JS, no
  compiler). It notifies on each change through `subscribe`, and the UI reads
  `current`.
- `DemoDocument` is the infrastructure wrapper for the page that the model
  writes to (`create()` / `createNull()`, `trackAppends()`).
- `KatexDemo` (AppObject) shows the model's state (preview, Send button, error
  notification, checkbox) and calls the model when the user types, toggles or
  inserts. After an insert it only does UI work: it clears the input. It
  declares the model in `watch`, so Oneput refreshes the UI on each change
  (see REFRESH_PATTERN).

If an app like this grows, the logic goes into the model. A PROVIDER does not
help, because the problem is the logic, not the number of actions.

## state and reactivity in oneput

### SUBSCRIBABLE and ONEPUT_NOTIFIER, SVELTE_STORE

- SOURCE
  - `Pull<T> = { get, subscribe? }`.
  - must have a `get`
  - if it has `subscribe` then it is a SUBSCRIBABLE
- SUBSCRIBABLE
  - is `Subscribable` interface which is the interface that defines how a reactivity system is consumed in Oneput.
  - `subscribe(onChange) => unsubscribe` (`Pull.subscribe`, `Subscribable`) as an interface
  - consumers of reactivity systems like REFRESH_PATTERN are agnostic to reactivity system used and assume `Subscribable = { subscribe }`. `watch` only listens and never reads; `onRefresh` reads through the model.
- REACTIVE_PROPS (see further down)
  - consumes a SOURCE (`Pull<T>`) passed directly to `FChild` (`textContent`, `htmlContent`, `attr`) or `Flex` (`attr`); `pullReader` listens to `source.subscribe` (if present) and `CTL_PULL`, and Svelte updates only that DOM node or attribute.
- PULL_OBJECT (see further down; escape hatch for custom `onMount` widgets)
  - consumes one SOURCE: it calls get() to read the value, and if the source is also SUBSCRIBABLE, it listens on the source's subscribe; and it consumes CTL_PULL, which is also SUBSCRIBABLE (a notifier). It always listens on it.
  - it does two other things:
    - it lives on one DOM node (created in onMount and destroyed with the node),
    - and it is the only code that writes that part of the node. Those two facts are what make it a PULL_OBJECT, not just any consumer.

There's 2 reactivity systems we've used at this point:

- (1) ONEPUT_NOTIFIER
  - `notifier()` in `lib/pull.ts`; no dependency
  - manual: you call `notify()` after each change
  - does not call the listener on subscribe
  - ONEPUT_CELL
    - cell() builds on top of ONEPUT_NOTIFIER.
    - you call `cell.set()` instead of `notify`
    - It is a value plus a notifier(), and set calls notify().
- (2) SVELTE_STORE
  - `writable` / `derived` / `get` from `svelte/store`;
  - plain JS, no Svelte compiler or components
  - automatic: each `set` / `update` is the notification
  - calls the listener once, straight away, when you subscribe
  - `derived` gives derived state, declared once
  - default for app models (MODEL_NOTIFIES); e.g. `KatexFormula`
- REFRESH_PATTERN is a consumer of a reactivity system; my preference is to use SVELTE_STORE
- KatexDemo's `formula` is in `watch` (REFRESH_PATTERN), and its `subscribe` is the checkbox's Pull source (CONTROLLED_PATTERN / REACTIVE_PROPS).

### CTL_PULL (ctl.pull)

- is a system built on top of ONEPUT_NOTIFIER
- ctl.pull is one notifier() held by `Controller` (public pull = notifier()), with two things added on top:
  - Delivery: `OneputController.svelte` puts it in `MountContext`, so `pullReader` (in `FChild` and `Flex`) and `onMount(node, ctx)` get the right instance's channel.
  - A convention:
    - a row calls `ctl.pull.notify()` after its own action;
    - `pullReader` (for REACTIVE_PROPS) and any custom `onMount` pull objects subscribe to it and read again.
- used by pull-backed rows such as `checkboxMenuItem` (in `source` mode) and `pullToggleMenuItem`.
- it exists so a row can repaint after its own action when its `Pull` source has no `subscribe` (for example a plain `let` variable):
  - An example is the BindingsEditor toggle, whose state is a plain `let whenIndex`. The click changes the variable, but a plain variable cannot notify listeners. So the row calls `ctl.pull.notify()`, and `pullReader` triggers Svelte to repaint.
    - COMMENT: maybe we need to convert BindingsEditor to REFRESH_PATTERN
  - If the source can notify (a store, signal, or cell), the source notifies `pullReader` (or the widget) directly.
- `checkboxMenuItem` is controlled (`CONTROLLED_PATTERN`). In `source` mode it passes a `Pull<string>` to `attr['aria-checked']` (`REACTIVE_PROPS`), so `pullReader` listens to `ctl.pull` and to the source. In `checked` mode Svelte writes `aria-checked` directly on each rebuild.
- `REACTIVE_PROPS` (via `pullReader`) is fine-grained: Svelte updates only that DOM node or attribute with no menu rebuild, and avoids writing custom `onMount` + paint code (`PULL_OBJECT`) for each kind of control.

### CONTROLLED_PATTERN / ctl.pull

COMMENT: The checkbox below is controlled, and in `source` mode it uses a PULL_OBJECT to
update `aria-checked`. These are two separate ideas; see INPUT_STATE_TERMS.

A controlled control only shows state. It never mutates itself, so the DOM and
the state cannot disagree. The state is the only truth.

`checkboxMenuItem` renders the row `<button>` with `role="checkbox"` and
`aria-checked`, plus a purely visual indicator (`aria-hidden="true"`). Because
there is no nested native `<input type="checkbox">`, the browser never toggles
or reverts the box on its own — no `preventDefault` or deferred `setTimeout`
paint is needed.

Checkbox example (`checkboxMenuItem` in `source` mode). What one click does:

1. The click runs the row's `action`. The row reads `source.get()` and calls
   `action(ctl, !value)`. The app writes its state.
2. The row calls `ctl.pull.notify()` synchronously. `FChild`'s `pullReader` sees
   the notification, re-reads `source.get()`, and Svelte sets `aria-checked` on
   the row `<button>` through `checkedElement`.

In `checked` mode (snapshot-driven), `aria-checked` is a plain string and
Svelte writes it directly on each menu rebuild; no `Pull` or `ctl.pull.notify()`
is used.

Parts:

- `checkboxMenuItem`
  - returns `MenuItem` built with `stdMenuItem` that is a row description (plain data)
  - in `source` mode, passes a `Pull<string>` to `attr['aria-checked']` (and binds `source.subscribe` if present)
  - it runs again each time `menu()` runs, which is on every invalidate.
  - In this case, we've created one and shared it; but the consumer could create their own using the language of oneput
- `pullReader` (`REACTIVE_PROPS` in `FChild.svelte` / `Flex.svelte`) - reads the `Pull<string>` on `attr['aria-checked']` in `source` mode (the old `PullCheckbox` `onMount` object was removed)
  - tied to the mounted `FChild` via `MountContext.pull` and Svelte 5's `createSubscriber`, cleaned up when the `Pull` is replaced or the component unmounts
  - subscribes to `source.subscribe` (if present) and to `ctl.pull`
  - Svelte (via `pullReader` and `checkedElement`) is the only code that writes `aria-checked` in `source` mode.
    - COMMENT: important link to CONTROLLED_PATTERN
  - on rebuild, Svelte keeps the same DOM node and passes the new row's `Pull` prop to `FChild`, so swapping the source works cleanly without re-running `onMount`
    - COMMENT: svelte only does this once per node even though there are multiple invalidations because the id stays the same
- `Pull`
  - pull source; it is HOW the row reads the state `({ get, subscribe? })`.
  - It is NOT the state.
  - In KatexDemo the state is `displayMode` in the model's store, and the Pull is just a window onto it.
    ```js
    checkboxMenuItem({
      ...
      source: {
        get: () => this.formula.current.displayMode,
        subscribe: this.formula.subscribe
      }
    })
    ```
- `Cell`
  - A cell is the state and its `Pull` in one object.
  - We only need it if we need something external to the checkbox that wants to update it
    - in katexdemo we might have a key binding that toggles display mode
  - A cell is not the only way to support outside writers.
    - Any Pull with subscribe works. For example, a notifier() works when the state lives elsewhere (an editor). A cell is just the easiest way when you own the state.
    - KatexDemo now uses its model's Svelte store, not a cell (see the Pull example above).
  - Create the cell once, eg as a field in an AppObject, never inside menu(). Otherwise each rebuild makes a new cell at its initial value, resetting the state on each rebuild.

### PULL_OBJECT - an object on a node that reads live state (`onMount` escape hatch)

Built-in Pull-backed rows no longer use `PULL_OBJECT` (`PullCheckbox` and
`PullToggleValue` were removed when `checkboxMenuItem` and
`pullToggleMenuItem` moved to `REACTIVE_PROPS`). `onMount` remains as the
escape hatch for custom DOM widgets that need direct DOM access.

Rows keep stable ids, so a rebuild reuses the mounted node and does not run
`onMount` again. A value copied into the row at build time then goes stale. A
custom widget that uses `onMount(node, ctx)` creates a small object on that
node, reads a `Pull<T>` source (`lib/pull.ts`), and is the only code that
writes that part of the node.

Because `onMount` runs once per node, an `onMount` widget keeps the first
build's `Pull` source across rebuilds; prefer `REACTIVE_PROPS` when a row can
pass a `Pull` directly to `textContent`, `htmlContent`, or `attr`. Each
`onMount` widget subscribes to `ctx.pull` (`MountContext.pull`, provided per
Oneput instance by `OneputController.svelte`) and unsubscribes when destroyed.

Rows:

- `checkboxMenuItem` — in `source` mode, uses `REACTIVE_PROPS` (passes a
  `Pull<string>` to `attr['aria-checked']` on `<button role="checkbox">`); in
  `checked` mode, Svelte writes `aria-checked` on each rebuild. Both modes are
  controlled (`CONTROLLED_PATTERN`).
- `pullToggleMenuItem` — uses `REACTIVE_PROPS` (passes a `Pull<string>` to
  `textContent` on its value `fchild` on the right). The title stays the
  label, so the row still filters.
- `toggleMenuItem` — snapshot-based, for callers that rebuild after each
  toggle. It has the same layout.

Rules for custom `onMount` widgets:

- Never write a text node that Svelte owns. Give the object its own fchild.
- Use `FChild` `onMount`, not the Flex mount map: Flex runs `onMount` once, on
  the parent Flex instance.
- For the source (`Pull`, `cell()`, `notifier()`), see Parts in
  CONTROLLED_PATTERN.

### REACTIVE_PROPS - an UPDATE_MECHANISM

Status: Built and active (`shared/components/pullReader.ts`, `FChild.svelte`,
`Flex.svelte`). Used by `checkboxMenuItem` (in `source` mode) and
`pullToggleMenuItem`.

`FChild` accepts a `Pull<T>` directly for `textContent`, `htmlContent`, or any
individual attribute in `attr` (e.g. `attr: { disabled: isDisabled, 'aria-checked': isChecked }`),
and `Flex` accepts a `Pull<T>` for any individual attribute in `attr`. Inside
`pullReader`, Svelte 5's `createSubscriber` turns `get` + `subscribe` (plus
`MountContext.pull` for plain `{ get }` sources) into a reactive read, so Svelte
updates only that DOM node or attribute when the source notifies — and every
resolved value still passes through `checkedElement` / `checkedRichContent`.
Consumers stay reactivity-agnostic: pass `{ get }`, `cell()`, `notifier()`, a
Svelte store, or a TC39 signal from `@oneput/signals` via `signalSource(sig)`.

What it changes, compared with PULL_OBJECT:

- Props flow on every rebuild. Svelte keeps the same `FChild` (or `Flex`) and
  gives it the new row's props, including a new `Pull` source. Swapping a
  `Pull` source on rebuild works cleanly: the old "the node still holds the
  first build's object" problem does not occur.
- `PullCheckbox`, `PullToggleValue`, and the pull boilerplate in `onMount(node, ctx)`
  are gone. `checkboxMenuItem` passes a `Pull<string>` to `attr['aria-checked']`,
  and `pullToggleMenuItem` passes a `Pull<string>` to `textContent` on its
  value `fchild`.

What it does not change:

- The checkbox is still controlled and ONE_WAY. REACTIVE_PROPS only changes how
  the DOM is updated.
- A plain `{ get }` source has no `subscribe`, so something must still say
  "read again" after a click. That is still `ctl.pull`, passed to `pullReader`
  inside `FChild` and `Flex` via `MountContext.pull`.

The main concern is which props get this treatment:

- **Prop by prop** (`checked`, then `value`, then `textContent`, ...) makes a
  list in `FChild`. Each item has its own rules: DOM property or attribute,
  who owns the text node, controlled or not. Each new kind of live row means a
  change to `FChild`.
  - COMMENT: I'm uneasy about this, as we're having to maintain a list of things
    that get treated this way and I'm wondering if it has the same generality as
    the PULL_OBJECT / "general escape hatch" approach we currently have (Oct-2026)
- **The general form** ("any `attr` value, and `textContent`, can be a `Pull`")
  removes the list. But every field then becomes "a value or a `Pull` of a
  value", and `Pull` becomes part of the description language, not a helper in
  `lib/`. In effect, everything becomes a signal. That is a large choice about
  Oneput's public model, and we must make it on purpose.

Note: a `Pull` is not a full signal. It has no automatic dependency tracking:
a source must say when it changed (`subscribe`). Svelte's `$state` tracks
reads by itself.

`REACTIVE_PROPS` is now the active mechanism for Pull-backed rows
(`checkboxMenuItem`, `pullToggleMenuItem`). `onMount` (`PULL_OBJECT`) remains
the escape hatch for custom DOM widgets that need direct DOM access.

### DEC_PULL - favour pulling and invalidation vs imperative

- favour using declaring menus (AppObject.menu); these are pulled; using invalidate to re-pull (re-update)
  - we still provide the ability to imperatively set the menu using setMenu for maximum freedom
- actions have been declarative for some time

### REFRESH_PATTERN - how the UI follows the model at scale

Status: built. `AppObject.watch` and `AppObject.onRefresh` exist
(`AppController`), and a refresh rebuilds the menu with `focusBehaviour:
'none'` (idea 4). KatexDemo uses them: its model is a Svelte store
(MODEL_NOTIFIES), and `onRefresh` only shows the error notification.

The UI is a function of the model's state. Any change to the model re-derives
all of the UI. This is the part of React that holds at scale, and it does not
need dependency tracking.

Callers come from many places: actions, async tasks, outer app objects that
hold `ctl`, and UI controls like the Send button. If each caller must remember
to refresh the UI, one of them will forget. Thus the model notifies, and one
refresh runs.

#### 1. MODEL_NOTIFIES - models notify; they do not know who listens

A model has a `subscribe`, the same shape as `Pull`. It calls its listeners
after each change. It does not know about Oneput.

Default: keep the model's state in a Svelte store (`svelte/store`). A store is
plain JS: it needs no Svelte compiler and no Svelte components. Oneput already
depends on Svelte, so it adds no dependency. Each `set` or `update` is the
notification, so the model never calls `notify()` by hand, and no method can
forget to.

```ts
import { writable, derived, get } from 'svelte/store';

class KatexFormula {
  private state = writable({ source: '', displayMode: false });

  // Derived state, declared once. The UI reads it, never the raw state.
  private view = derived(this.state, ({ source, displayMode }) => {
    const c = compile(source, displayMode);
    return { source, displayMode, preview: ..., error: ..., canInsert: ... };
  });

  subscribe = (onChange: () => void) => this.view.subscribe(() => onChange());
  get current() { return get(this.view); }

  // Writes go through methods, so the model keeps its rules.
  setSource(source: string) { this.state.update((s) => ({ ...s, source })); }
  toggleDisplayMode() { this.state.update((s) => ({ ...s, displayMode: !s.displayMode })); }
  insert() { if (!this.current.canInsert) return false; ...; this.setSource(''); return true; }
}
```

Keep the store private. Callers change state only through the model's methods,
and read it through `current`.

Not the default: a hand-written `notifier()` with a `notify()` call at the end
of each method. It works, because `watch` only needs `subscribe`, but each new
method must remember to notify. Another library (valtio, signals) also works
through a one-line `subscribe` adapter.

Actions, async code and outer objects only change the model. They do not
refresh the UI.

```ts
actions = {
  [OneputAction.SUBMIT]: { action: () => this.formula.insert() },
  TOGGLE_DISPLAY_MODE: { action: () => this.formula.toggleDisplayMode() }
};
```

#### 2. ONE_REFRESH - the AppObject has one refresh, and it is idempotent

A refresh derives all of the UI from state. It never asks what changed.
Running it twice gives the same UI as running it once.

Oneput already knows how to re-pull the declarative parts, `menu()` and
`actions()`, so it does that itself. The AppObject gives an optional
`onRefresh` hook for the imperative parts that Oneput cannot know about:
input chrome, notifications, the placeholder.

```ts
// Oneput, on a refresh:
app.onRefresh?.();
ctl.menu.invalidate();
if (typeof app.actions === 'function') ctl.app.invalidateActions();

// KatexDemo
onRefresh = () => {
  ctl.ui.invalidate(); // reads the layout again; inputSend.enabled calls formula.canInsert()
  if (formula.error) ctl.notify('Invalid katex: ' + formula.error);
  else ctl.clearNotifications();
};
```

An AppObject with no imperative parts needs no `onRefresh`.

`onRefresh` only reads the model. If it changes the model, the model notifies
again and the refresh loops.

The signal is blunt: it says "something changed", and nothing more. This is
on purpose. If the refresh cannot branch on what changed, it cannot get out of
step with the state. If each event updates its own part of the UI, N events
and M UI parts give N × M paths. With one refresh, there is one path.

A notification can carry data (for example a DOM `CustomEvent` with
`detail`). If Oneput passes it to `onRefresh`, it is a hint for speed only.
The UI must still be correct when the hint is ignored. Meaning goes in
DOMAIN_EVENTS.

#### 3. FRAMEWORK_WATCH - the framework wires the subscriptions

The AppObject declares the models it shows in `watch`: a list of things that
have a `subscribe` method. Oneput does the subscriptions, in the same way as
for the declarative `events` handlers.

```ts
class KatexDemo implements AppObject {
  watch = () => [this.formula];
  onRefresh = () => { ... }; // see ONE_REFRESH
}
```

`watch` is a function, like `menu`. Class field initializers run before the
constructor body, so a plain array (`watch = [this.formula]`) could hold
`[undefined]` when `formula` is a constructor parameter property. A function
runs later, when Oneput calls it.

Lifecycle:

- Start and resume: after `onStart` / `onResume`, Oneput calls `subscribe` on
  each item in `watch`, and keeps the unsubscribe functions. It then refreshes
  once, because the model can change while the AppObject is not current.
- Suspend (a child AppObject runs on top) and exit: Oneput unsubscribes all.
  Thus an AppObject that is not current does not repaint.

When a model notifies, its listeners run at once, in the same call. Oneput's
listener does not refresh at once. It schedules one refresh, and more
notifies before that refresh do not add more. Thus a model can notify freely:
`insert()` that also calls `setSource('')` gives one refresh, not two.

No AppObject writes subscribe and unsubscribe code by hand, so none can leak.
For many models, add each one to `watch`. They share one refresh.

Limit: Oneput reads `watch` when it subscribes. If the AppObject replaces a
model later (for example, it opens a different document), the new model is
not watched. Because `watch` is a function, a possible fix is a call that
makes Oneput call it again and subscribe again, like `ctl.app.invalidate()`
for `actions`.

#### 4. INTENT_IS_NOT_STATE - transient intent does not go through refresh

Some things are an intent for one moment, not state. Focus is the main
example: KatexDemo used to pass `focusBehaviour: 'none'` only for the display
mode toggle, so that it did not move the focus. A refresh cannot know this,
because it does not ask what changed.

Fix the default, not the refresh: a refresh rebuild keeps the focus where it
is. Only a new menu (`setMenu`, a new AppObject) moves it. Then the refresh
needs no arguments. Oneput's refresh now always rebuilds the menu with
`focusBehaviour: 'none'`.

If an action really needs a one-time intent, the action states it to Oneput
directly. It does not pass it through the model.

#### 5. DOMAIN_EVENTS - domain events are for meaning, not repaint

Events that say what happened go in `AppEventMap` and `ctl.appEvents`. Other
listeners use them: save, log, analytics, an outer app object.

```ts
interface AppEventMap {
  'katex:inserted': { html: string };
}
```

The UI never depends on these events to repaint. The model notification
(MODEL_NOTIFIES) already does that.

#### How the cases resolve

- Typing: `onInputChange` calls `formula.setSource`, then the model notifies
  and the UI refreshes.
- The submit key and the Send button: both run the SUBMIT action, then the
  model changes, notifies and the UI refreshes.
- Async: when the work finishes, it changes the model, which notifies. Nothing
  extra is needed.
- Outer app objects with `ctl`: they change the model. They do not call the
  AppObject.

Risk: a model that changes very often refreshes very often. `invalidate`
coalescing handles the menu. Batching is the framework's job, not the app's.

## MenuLike (menu and menu-like contract)

Working name: **MenuLike** (rename later if a better term lands).

`setMenu` / `menu()` govern the **list** menu. More generally, anything that
owns the menu area should honour this MenuLike contract:

- a focus that can be moved (calendar: up/down and left/right; list: next/prev)
- ability to filter/search, or turn it off
- an action that fires on the focused thing (may load a new menu / AppObject)
- identity
  - item id + last-action tracking (where it applies)
- filter / generative
  - chat: often generative
  - calendar: often neither
  - traditional list: either
  - katex demo: generative used for preview

`replaceMenuUI` is **not** MenuLike — it only swaps pixels (alerts /
confirmations). Using it for calendar/chat means rebuilding focus, filter, and
activate yourself.

## Composition and ownership

SUMMARY: we start with who "owns" what. We have the host application which authors/owns its own AppObject's and layout. It might create its own reusable components like RICH_MENU_ITEM's or reusable AppObject's (using `SharedCtl`). By contrast a 3rd party is by definition reusable but can't assume too much about the layout of the host application; it sticks with RICH_MENU_ITEM's and shared AppObjects (`SharedCtl`) or provides 3rd party chrome that the consumer can add to its ui layout. The menu area is the most prominent feature of Oneput's ui, the focal point. The current menu gets to own the most significant real estate including a fixed header and footer and the content in between. The current menu is owned by the current active AppObject. They operate within the Oneput application which owns the overall UI and layout. Shared AppObjects own less than host AppObjects; they take `SharedCtl` and have more restricted access to layout chrome.

- The Oneput application owns the layout, overall UI and any normal AppObject's usually including the initial aka root AppObject.
- AppObject's own the menus that are shown during their lifetimes.
- The current menu (created by `setMenu` usually via declarative `AppObject.menu`) owns the menuUI excluding the "layout" menu ui.

To create and compose reusable "components" including 3rd party components we have several strategies:

- 3rd party providers can call signals (which the hosting ui should handle eg `inputAccept`, `inputSend`, etc.) and set flags (`enableGoBack` etc) and use AppObject lifecycle (imperatively or declaratively: onMenuOpenClose, onBack etc). These don't give much control over the ui but they do handle very common situations.
- create a RICH_MENU_ITEM
  - for bespoke ui that you want to show in the menu area which acts as the central display area of oneput
  - eg a calendar
  - it might be that the host application builds its own AppObject or even a shared AppObject (`SharedCtl`) around a 3rd party RICH_MENU_ITEM giving it the most freedom to do things
  - 3rd party providers should provide RICH_MENU_ITEM's, shared AppObjects, and any business logic formatting functions as 3 separate things maximising consumer options
- create a shared AppObject (`SharedCtl` in `create` / ctor)
  - particularly useful for 3rd party but may also be good for internally reusable AppObject's
  - limited access to layout to avoid creating chaos; instead can send signal to the host UI like "inputAccept" etc
  - may incorporate RICH_MENU_ITEM's to achieve a desired result
- create an AppObject
  - AppObject's are created for the Oneput application; they have full access to the UI/layout because it is also owned by the Oneput application
- 3rd party chrome
  - examples are the "menu item count" widget, or a widget that shows the time
  - the host application
- TODO
  - what we haven't covered is a 3rd party shared AppObject that might want to set or influence 3rd party chrome when its active

## ONEPUT_FILE_LAYOUT

An application can wire the same behavior into more than one UI system. Keep
each UI system in its own surface directory under `ui/`. For example, Frame
chrome and Oneput AppObjects are separate wiring systems even when they use the
same application actions.

```text
ui/
  frame/
    Chrome.ts
    icons.ts
  oneput/
    init.ts
    ActionProvider.ts
    icons.ts
    apps/
      ChromeStatusApp.ts
```

Use `ui/oneput/apps/` for all AppObjects, including applications that currently
have only one AppObject. This gives every Oneput integration one stable place
to grow.

- Use a named file such as `ChromeStatusApp.ts` while an AppObject has no
  private support files.
- When an AppObject grows, move it into a named directory and use `App.ts` as
  its entry point:

  ```text
  ui/oneput/apps/
    RootApp.ts
    node-metadata/
      App.ts
      Fields.ts
      App.test.ts
  ```

- Put files shared by several AppObjects in `ui/oneput/shared/`. Do not create
  `shared/` for code that has only one owner.
- Put surface-wide Oneput wiring, such as initialization, action providers, layouts,
  and icon registration, beside `apps/` in `ui/oneput/`.
- Put AppObject-private wiring inside that AppObject's directory.
- Do not use `ui/lib/` for top-level wiring. Reserve `lib/` for reusable,
  lower-level implementation primitives.
- Do not use filename underscores for support files after the directory gives
  them a clear namespace. Prefer `ui/oneput/ActionProvider.ts` to `_actionProvider.ts`.

Keep application behavior outside the UI surface directories. Inject the same
behavior objects into each surface adapter that needs them. For example,
`ui/frame/Chrome.ts` and a Oneput AppObject can both receive `Actions`; Frame
chrome must not depend on a Oneput action provider only to reach those actions.

## Layout params vs direct UI (`inputSend`, `inputAccept`, `inputReject`)

Shared AppObjects should not assume where host chrome lives. They advertise
chrome roles with layout params (not lifecycle):

- `inputAccept` — accept the current choice (e.g. Done on SetDate; confirm key capture). Exit stays in the AppObject’s `run` when needed.
- `inputSend` — send / submit a message (e.g. Eliza chat)
- `inputReject` — dismiss (e.g. abort key capture in BindingsEditor)
- exit without a result — not a layout param
  - AppObject calls bare `ctl.app.exit()` (no payload)
  - typically from `onBack` / goBack, or `onMenuOpenChange` when the menu closes
  - opt in with flags `enableGoBack` and `enableMenuOpenClose`
  - host layout surfaces ← and X from those flags
  - when the menu is closing, `exit` / `closeAndExit` wait for the close outro before pop; when the menu is already closed, pop is immediate

The host layout decides how to surface these — commonly on `inputUI.right`, even
when the input field itself is disabled. Shared button chrome lives in
`shared/ui/buttons.ts` (`acceptButton`, `sendButton`, `rejectButton`).
A reusable host shell is `shared/ui/layout/StandardLayout.ts` — close over host
icons in the install factory (`(ctl, params) => StandardLayout.create(...)`).

`SharedCtl` (type-only allowlist) is what reusable / 3rd-party AppObjects take in
`create` / the constructor — hosts still pass the real `Controller`; the
constructor is typed narrower so it cannot call layout-direct APIs like
`setInputUI`.

Host-owned AppObjects retain full `setInputUI`. If the layout also maps these
signals onto `inputUI.right`, those can clash (`ui.update` replaces `inputUI`
from the layout; `setInputUI` patches it). That is an acceptable first-party
footgun:

> Host layouts may surface `inputAccept` / `inputSend` / `inputReject` (e.g. on
> `inputUI.right`). If your own AppObjects also call `setInputUI`, those can
> clash — coordinate them. Shared AppObjects use `SharedCtl` and cannot set
> input UI, so they don’t have this risk.

“Coordinate” can mean composing in the layout (e.g. adornments from the
AppObject plus Accept from `inputAccept` in one `right` flex), not only
“use one or the other.”

## RICH_MENU_ITEM's

- examples
  - set date
  - set time

## ENTER_SEMANTICS - enter key semantics

Recall we have `DO_ACTION` which triggers a menu action for the currently focused menu item; and we have `SUBMIT` action which submits the input. It's common for both of these to be the `Enter` key. The AppObject author (consumer) can of course use a different key.

Factors (ENTER_SEMANTICS_FACTORS)

- tabbing from browser native input focus to a button focus (eg a submit/send button or even the menu open/close button etc) and hitting `Enter` should trigger that button using native browser functionality
- similarly for `Space` should also trigger the button under focus using native browser functionality
- a focused menu item (using oneput synthetic menu item focus) implies `DO_ACTION` should trigger; it's common to bind `Enter` to `DO_ACTION`; so we want to allow for this binding
- sometimes we need `Enter` even when natively focused on a button - eg key capture in a bindings editor that has to intercept everything
- the consumer may want `Enter` to generate a newline when the input is a textarea
- there is no value in `Enter` generating a newline when the input is a single line; `Enter` is more free for use elsewhere in this scenario; this is also often the more common scenario; switching to a multiline input suggests the user has been put into a temporary dedicated authoring mode in order to write something more substantial.
- mobile users don't care about `Tab` or `Enter` as ux is driven by touch and soft-keyboard
- `$mod+Enter` might be a common binding choice for `SUBMIT`

Example: see KatexDemo. Here we have a multiline input where we type latex; we have a checkbox-based menu item that toggles display mode. We have a submit button. KatexDemo uses INPUT_ROW (below).

We have 3 settings that we can vary to achieve a satisfactory outcome based on these factors.

- (1) `rows` in `setInputUI`
  - just sets if we're multiline or not; if multiline the consumer then needs to decide what ENTER_SEMANTICS they want
  - `InputController.isMultiline` detects multiline textarea; single line textarea counts as a multiline because native `Enter` will still generate a newline
- (2) `enableMenuItemFocus` (default true)
  - if `false` removes menu item focus and related actions that change it, gates the `DO_ACTION` binding associated with this focus but does not disable the menu item action itself; it signals to the user that keyboard menu selection/activation semantics are no longer present but that doesn't prevent them from activating the present menu items by other means: dedicated key binding, touch/click, native tab focus
  - by contrast: `enableMenuActions` disables the action but does not change the appearance or disable menu item focus; it's used to temporarily freeze interactivity; the 2 could be combined along with styling to disable the menu (TODO: we might set a disable flag on the input so CSS styling can reflect the change)
- (3) `enableNativeActivation` (default true)
  - if native browser focus is on a button, this will take precedence over any declared oneput binding for `Enter` and `Space`; (a modifier on `Enter` or `Space` or any key is considered a different binding)

COMMENT: dead combination: `enableMenuItemFocus: false` + `enableNativeActivation: false` leaves `Enter` doing nothing anywhere except a newline in a textarea.

### INPUT_ROW (pattern)

INPUT_ROW keeps menu item focus on and still gives `Enter` to a textarea. Use it when a menu has a few controls next to a multiline input.

- One row stands for the input (in KatexDemo, the preview). It is focusable (not `ignored`) and has no `action`.
- When that row has focus, `DO_ACTION` finds no action and returns false. Thus `Enter` falls through and the textarea writes a newline.
- When a control row has focus, `Enter` runs `DO_ACTION` on it as usual.

Three rules keep native focus and menu focus in step:

1. Keyboard focus on the input row focuses the input.
2. Keyboard focus on a control row blurs the input.
3. When the input gets focus, menu focus moves to the input row.

```ts
// rules 1 and 2: one AppObject hook, thus no code on each row
onMenuItemFocus = ({ menuItem, cause }) => {
  if (cause !== 'keyboard') return;
  if (menuItem?.id === INPUT_ROW_ID) ctl.input.focus();
  else ctl.input.blur();
};
// rule 3: in onStart (unsubscribe in onExit)
ctl.input.subscribeFocusChange((focused) => {
  if (focused) ctl.menu.focusMenuItemById(INPUT_ROW_ID);
});
```

Rules 1 and 2 respond only to `keyboard`. Pointer hover and invalidate also move menu focus, and they must not take focus away from the input while the user types. Rule 3 moves focus with cause `programmatic`, which `onMenuItemFocus` ignores, thus the rules do not loop. Every row other than the input row blurs the input, thus a new row needs no extra code.

Compare setting (2): `enableMenuItemFocus: false` also frees `Enter`, but it removes keyboard menu selection completely.

### LIVE_EDIT (pattern)

`LIVE_EDIT` lets the shared Oneput input edit the value represented by a menu
row. The row is the selected edit target; it does not become a native form
field. The menu must have one clear owner for the input at a time.

LIVE_EDIT is the first example of INPUT_CLAIM usage.

Input ownership is a first-class **input claim** (`InputScope.claim`). An active
claim routes typed text to `claim.write`. Raw `input-change` still broadcasts
for diagnostics and history; only the semantic route is exclusive. Closing the
AppObject's `InputScope` (suspend / exit) releases any remaining claim.

There are two patterns.

#### GATED_LIVE_EDIT aka Mixed-menu editing

COMMENT: "gated" means you have to activate the menu item to do the LIVE_EDIT; "mixed" means you might have a normal menu that you can filter on but you want to add a LIVE_EDIT item to it; this is where we have to be careful because the menu may want to filter and that can cause issues if LIVE_EDIT is activated on focus (ungated) rather than menu item activation...

Use this when typing normally filters a menu that contains some editable rows.
Focusing an editable row is not enough to edit it. The user must activate the
row to transfer input ownership.

Prefer `MenuLiveEdit` (`shared/behaviors/liveEdit/MenuLiveEdit.ts`). Opted-in
rows from `liveEdit.item()` / `bind()` / `field()` claim the shared input with
a release policy (Back, focus leave, owner removed, AppObject exit).

- Activate acquires an input claim (suspends filter / generative).
- Activate again, move menu focus, or back releases the claim.
- Default `resumePrevious: 'restore'` puts the previous filter query back.

```text
filtering
  └─ activate editable row → claim (editing)
       ├─ activate again → release → filtering
       ├─ move menu focus → release → filtering
       └─ back → release → filtering (back does not exit)
```

Set `clearInputAfterAction: false` so activate does not clear the claimed value.

For multiline input, validation, or commit/cancel workflows, launch a dedicated
editor AppObject instead of adding more modes to the current AppObject.

#### FOCUSED_LIVE_EDIT (ungated)

A row claims the input when it receives menu focus. It does not claim during
`menu()` construction, and it does not need an action.

Use this only when filtering is off and most or all focusable rows are editable:

```typescript
settings = { enableFilter: false };
```

Prefer `FocusedMenuLiveEdit` (`shared/behaviors/liveEdit/FocusedMenuLiveEdit.ts`).
Rows from `liveEdit.item()` / `bind()` attach `MenuItem.onFocus`, which claims
the shared input. Moving focus hands over: previous claim releases, then the
new row claims. Claiming the same row again is idempotent (safe under
invalidate).

Claim-on-focus in a filtered mixed menu is hazardous:

- Opening the menu can focus an editable row and immediately replace the filter input.
- Filtering can move focus onto an editable row while the user is typing.
- Pointer hover can unexpectedly start editing.
- An invalidation can appear to re-enter editing.

For mixed filtered menus, prefer `MenuLiveEdit` (claim on activate).

If you need claim-on-focus in a mixed menu anyway, filter by
`MenuItemFocusCause` and accept only deliberate keyboard navigation:

```typescript
onFocus: (_ctl, { cause }) => {
  if (cause === 'keyboard') {
    this.claim(id, binding);
  }
};
```

Do not claim on `open`, `filter`, or `invalidate` in that case. Pointer
activation can still use the action path.

`FocusedMenuLiveEditExample` in `oneput-demo` is the minimal whole-menu example.
`AddEntry` in TomatoTimer is a larger example of the same idea.

## SUBMIT_PATTERN and `[OneputAction.SUBMIT]`

Oneput has a built-in submit action with a default key, ⌘Enter. On the default path, you keep that built-in action and just tell it what to do with setSubmitHandler. TODO: we could make this declarative by providing a onSubmit handler to `AppObject`.

On the other path, you declare your own action with the same id, `[OneputAction.SUBMIT]`, in AppObject.actions. The same ⌘Enter key then runs your action, and the built-in is skipped.
Not specifying the binding means "use whatever key submit already has". If we specify a binding against `[OneputAction.SUBMIT]` is equivalent to "in this AppObject, submit is now this key" (when we exit the AppObject the submit binding comes back).

## MENU_LIFECYCLE

Menu callbacks observe a fully resolved menu snapshot. When a closed menu opens,
Oneput rebuilds its rows, resolves synthetic focus, and applies that state before
it calls any AppObject menu callback.

Callbacks then run in this order:

1. `onMenuOpenChange({ open: true })`
2. `onMenuUpdate({ cause, menuId, menuItem, index })`
3. `onMenuItemFocus({ menuId, menuItem, index })` when focus was resolved or changed

`onMenuUpdate` also runs after `setMenu()` and filtered redisplays while the menu
is open. Use it when code must react to a replaced item even if the focused
index stays the same. `onMenuItemFocus` is for focus changes only.

`onMenuUpdate` does not run when `setMenu()` only stores rows for a closed menu.
It runs when those rows become the displayed snapshot during open.

`cause` identifies the outer operation that produced the snapshot:

- `set-menu` — `setMenu()` replaced the displayed menu
- `invalidate` — `invalidate()` rebuilt or redisplayed the menu
- `input-change` — an input event redisplayed the menu
- `open` — opening refreshed a previously closed menu

## Nested menus

Oneput has no menu stack. One AppObject can show several menu levels (a list, then one item, then a detail). The AppObject changes the menu itself and tells Oneput what Back does (see BACK_HANDLING). There are two patterns.

### IMPERATIVE_NESTING - `setMenu` + `setOnBack`

Each level is a method. It sets the title, the Back handler and the menu. Back calls the method of the parent level. Example: `BindingsEditor` (actions list → one action → capture keys → "when" flag).

```ts
private listUI = () => {
  this.ctl.ui.update({ params: { menuTitle: 'Items' } });
  this.ctl.app.setOnBack(() => this.ctl.app.exit()); // top level: leave the AppObject
  this.ctl.menu.setMenu({ id: 'list', items: items.map((i) => row(i, () => this.itemUI(i))) });
};

private itemUI = (item: Item) => {
  this.ctl.ui.update({ params: { menuTitle: item.name } });
  this.ctl.app.setOnBack(() => this.listUI()); // Back goes to the parent level
  this.ctl.menu.setMenu({ id: `item-${item.id}`, items: [...] });
};
```

- Good for a flow of steps, where each step does some setup (key capture, input placeholder, modal flags).
- Each level must set everything it needs, because the previous level's title, params and Back handler stay until something replaces them.

### DECLARATIVE_NESTING - level state + `menu()` + `onBack`

The current level is state. `menu()` (and `layout.params`, if it is a function of state) build from that state. The declarative `onBack` moves the state up one level. Fits REFRESH_PATTERN: when the level is in the model, `watch` refreshes the UI, and nothing calls `invalidate`.

```ts
level: { kind: 'list' } | { kind: 'item'; item: Item } = { kind: 'list' };

menu = () =>
  this.level.kind === 'list'
    ? { id: 'list', items: items.map((i) => row(i, () => this.open(i))) }
    : { id: `item-${this.level.item.id}`, items: [...] };

onBack = () => {
  if (this.level.kind === 'list') return this.ctl.app.exit();
  this.level = { kind: 'list' };
  this.ctl.menu.invalidate(); // or: write to the model, and `watch` refreshes
};
```

- Good when levels are views of the same data, with no per-level setup.
- The UI is always a function of the level, thus no level leaves stale state behind.

### BACK_HANDLING - who handles Back, and when Back is available

`ctl.app.goBack()` uses the first of these that applies: an active input claim, `enableGoBack: false` (stop), the `setOnBack` handler, the AppObject's `onBack`, then pop to the parent AppObject (or the root-exit handler). Thus a nested level gets Back before the AppObject stack does. Oneput clears `setOnBack` each time an AppObject starts or resumes (an exit resumes the parent), thus a handler does not leak into another AppObject.

`setOnBack` and `onBack` mean the same thing to `ctl.app`: the AppObject handles Back itself. Thus the AppObject also decides when to `exit()`. At its top level, the handler must exit (or do something else useful), or Back does nothing there.

`ctl.app.canGoBack()` answers "does Back have somewhere to go?". The layout's Back button and the Back menu rows (`OneputActionProvider` BACK, jsed's back row) use it to show or hide themselves. Oneput knows the AppObject stack, but it cannot know what a Back handler does. Thus a handler does not count by itself, and the AppObject reports its own levels with `hasBackLevel`:

| Case                                                          | `canGoBack()`                              |
| ------------------------------------------------------------- | ------------------------------------------ |
| a parent AppObject, or a root-exit handler                    | true (`exit()` always has somewhere to go) |
| a root AppObject with no Back handler                         | false                                      |
| a root AppObject that handles Back, with no root-exit handler | `hasBackLevel?.() === true`                |
| `enableGoBack: false`                                         | false                                      |

COMMENT: `hasBackLevel` only matters in one case: a root AppObject, with no root-exit handler, that handles Back itself (setOnBack or onBack).

```ts
// FilePicker: a parent folder is a level
hasBackLevel = () => this.path !== '/';
onBack = () => (this.path === '/' ? this.ctl.app.exit() : this.navigateTo(this.parentPath()));
```

The AppObject keeps `hasBackLevel` correct for its own levels. It never needs to know whether it has a parent, because `ctl.app` adds that part. When `hasBackLevel` is omitted, a root AppObject with levels hides the Back rows, but Back still works.

StandardLayout's header Back button also uses `canGoBack()`. When Back has nowhere to go, a spacer of the same width takes its place, thus the title does not move. The layout reads `canGoBack()` on each build, like an affordance's `enabled`. Changes to the AppObject stack rebuild the layout, and so does a `watch` refresh. An AppObject that changes `hasBackLevel` imperatively (for example on a folder change) calls `ctl.ui.invalidate()`.

All levels share one set of `actions`, bindings, `settings` and lifecycle hooks. When a level needs its own keys, flags or cleanup, use a child AppObject (`ctl.app.run`) instead.

## App structure - STACK_MODE and ROUTED_MODE - two ways to move between AppObjects

Oneput keeps a stack of AppObjects. The current AppObject is on top, and its parents are below it.

- STACK_MODE: `ctl.app.run(child)` puts the current AppObject below `child`, as its parent. `ctl.app.exit(payload)` removes `child`, and the parent continues with `onResume({ payload })`. Back follows the stack (see BACK_HANDLING). Use STACK_MODE when the child is a side trip that returns to the parent, for example a picker.
- ROUTED_MODE: `ctl.app.replace(next)` puts `next` in the place of the current AppObject. The stack below does not change, and `next` has no parent relation with the AppObject that it replaces. Use ROUTED_MODE when something outside the AppObjects decides what comes next, for example a state machine.

The two modes can mix. A routed AppObject can start STACK_MODE with `ctl.app.run`. `replace` always acts on the current AppObject, whichever it is. Thus a child can call `replace` to change to a different child, and the parent stays below and gets `onResume` when that child exits. But a router must wait until the stack is back at its AppObject, because a `replace` while a child is current replaces the child, and the routed AppObject stays below it.

`ctl.app.exitToRoot(payload?)` returns to the stack root without a reference to it. Suppose the stack is `[ChatUI, ChatActionsUI, ChatsUI, RenameChatUI]`. After saving, `RenameChatUI` calls `exitToRoot("done")`: the children get `onExit`, top first, and only `ChatUI` gets `onResume({ payload: "done" })`. One `app-change` follows the resume and UI setup, so `routeApp` can route again. The target is the actual stack root, which is the routed AppObject only when routing started there. At the root or with no app, the call does nothing. It keeps the menu state and waits for a close outro already in progress. See `architecture.md` for pending exits and calls during resume.

### App structure (ROUTED_MODE and STACK_MODE)

#### xstate patterns

xstate has 2 patterns that we use:

1. nested states - a state in a machine contains child states; when the machine transitions to this state, it must transition to one of the child states within; transitions must reference a child state when dealing with this state.
2. invoked child actor - a state may invoke a child actor when a state is transitioned to; the machine can talk to the child actor and vice versa (sendParent, sendTo). The child actor can have its own state machine.

#### ROUTED_MODE and app structure

ROUTED_MODE means we have a state machine (R) that controls what AppObject Oneput displays and how/when to transition between AppObject's. A map (AppMap which we'll call M here) provides labels that map to AppObject creation functions for this purpose.

An AppMap is a map whose keys are state labels and whose values are:

- (1) (ROUTED_IMP) an AppObject creator fn,
  - R manages an AppObject for the lifetime of the associated state; the AppObject is passed `send` which allows them to send events to R
  - use imperative AppObjects here; prefer 2a when using declarative AppObjects
    - if we use a declarative AppObject here, we are running a second unattached actor
- (2) a `ChildRoute`,
  - uses invoked child actor xstate pattern
  - communication can occur between the actors but the state machines do not see eachother
  - `fromChild` generates the `ChildRoute`, 2 flavours:
    - (a) (ROUTED_DECL) `fromChild(id, MakeApp)`
      - actor is a declarative AppObject created using MakeApp
      - this is the declarative version of (1) above
    - (b) (ROUTED_REC) `fromChild(id, AppMap)`
      - actor is a nested ROUTED_MODE machine, call it R' . So this is fully recursing the parent.
      - gives you nested states that are reusable, isolated multi-screen flows
      - suppose a setup wizard (pick provider → enter key) is needed from both home and chat — as an invoked child machine with its own AppMap, it keeps its own private context and events and can be invoked from multiple states in R without duplicating states or bloating R
- (3) (ROUTED_GROUP) another AppMap, then we are using the nested states pattern.
  - uses nested states xstate pattern
  - the nested states are inside R (like form: { editing, confirm })
  - R is still the single machine/actor, and routeMachine walks into the nested AppMap to show the plain AppObject for the active sub-state (Form or Confirm), still passing R's send.

#### STACK_MODE and app structure

In STACK_MODE we have a root AppObject (R). This can be imperative or declarative.

- R can push imperative or declarative child AppObject's.
- R can also replace itself.

### Example ROUTED_MODE

Example: `routeApp` with an XState machine (from the `/routed` demo in `apps/oneput-demo`). The machine has the states `welcome`, `form` and `done`, and `form` has the child states `editing` and `confirm`. Each AppObject gets a `send` function when it is made (`Welcome.create(ctl, send)`, where `send` calls `actor.send`), and its menu items call it to send the machine an event, for example `action: () => this.send({ type: "NEXT" })`. The AppObjects only send events (NEXT, BACK, RESTART); they do not call `run` or `replace` themselves.

`routeApp` replaces the caller with the first routed AppObject. In the demo the page runs a blank AppObject, and `routeApp` replaces it at once, so the stack is `[Welcome]`, then `[Form]`, then `[Form, ColourPicker]` while the picker is open. Each routed AppObject is the root.

Routed AppObjects should not call `ctl.app.exit`; the machine decides the flow. If a routed root exits anyway (or the user goes Back, when it is enabled), it is a root exit: `routeApp` sees on `app-change` that its AppObject is gone and stops, and Oneput calls the handler set with `ctl.app.setOnRootExit`. That handler belongs to the app, so the app can tell its machine there (and route again if it wants). `routeApp` does not tell the machine.

```ts
// The map has the shape of the machine: `form` has the child states
// `editing` and `confirm`, so its entry is a map of them.
const apps = {
  welcome: () => Welcome.create(ctl, send),
  form: {
    editing: () => Form.create(ctl, send),
    confirm: () => Confirm.create(ctl, send)
  },
  done: () => Done.create(ctl, send)
};

routeMachine(ctl, actor, apps); // shared/routing/xstate/routeMachine.ts

// routeMachine calls routeApp like this:
routeApp(
  ctl,
  // source
  { get: () => actor.getSnapshot(), subscribe: ... }, // the machine
  // appFor
  (snapshot) => findApp(snapshot.value, apps).make(snapshot), // the AppObject for a state
  // key
  (snapshot) => findApp(snapshot.value, apps).path // for example 'form.confirm'
);
```

- `source` is our xstate machine wrapped as a `Pull`
  - `source.get()` could return a state name, but for xstate, it makes sense to return the `snapshot` - see `key` below
- `snapshot` comes from `source.get()`
- `appFor(sourceGetResult)` is passed `source.get()` which in the above example is `snapshot`; it's convenient to pass something like `snapshot` to give us the most options (for example `snapshot.context`)
  - in xstate, `snapshot.value` is a string (`'welcome'`) for a state with no children, and an object (`{ form: 'confirm' }`) for a state with child states
  - each entry in `apps` is either a function (show this AppObject for the state and all its children) or a map (the state has children; look up the child state in it)
  - `findApp` walks `snapshot.value` and `apps` together, one level at a time (it recurses), until it finds a function. For `{ form: 'confirm' }`: `apps.form` is a map, so it looks up `confirm` in it, and finds `Confirm`
    - one hash lookup per level of nesting; the order of the entries does not matter
    - parallel states (more than one active child) and a state that `apps` does not have throw an error
- `key(sourceGetResult)` is passed `source.get()`;
  - used to determine if `routeApp` should `replace` with a new AppObject or stick with the current one WHEN it syncs.
    - it is the path that `findApp` walked, for example `'form'` or `'form.confirm'`. If `apps.form` were a function, the key would be `'form'` in both child states, and the AppObject would not be replaced when the machine moves from `editing` to `confirm`
  - `routeApp` internally syncs only if its AppObject is current (if a child is running, it just waits) AND when:
    - `source.subscribe` calls `onChange`
      - eg our xstate machine changes states
    - app-change: Oneput fires it after any AppObject has settled.
    - Once at the start: right after the first replace, in case the machine moved during it.
    - note: if its AppObject has left the stack (for example, after a root exit), routeApp stops, and does not wait.

### ROUTED_MODE behaviour

- A child that is done (in a final state) keeps the AppObject that is shown until the parent's `onDone` moves it on; a child that is not there yet is not routed either. `resolveRoute` returns undefined for both.

Oneput has no `send`. The code that sets up ROUTED_MODE decides its own send mechanism (for example `actor.send` for XState), and injects it into each routed AppObject when it makes it. The injection happens in `appFor` (here, in the `apps` map). `routeApp` only calls `appFor` and never sees `send`, so it works with any send mechanism. This has three results:

- An AppObject that gets a `send` knows that it is in ROUTED_MODE and that it can send events. An AppObject without one is not routed. The map of state to AppObject (`apps` above) shows which AppObjects can send.
- The type of `send` lists the events of that machine, so Oneput does not need to know them.
- A child in STACK_MODE does not get `send`. It returns its result with `ctl.app.exit(payload)`, and the routed AppObject (its parent) decides in `onResume` which event to send. Thus a child such as a picker stays reusable, and the machine does not move while a child is open.

`replace`, `exit`, and `exitToRoot` do not check who calls them. An AppObject that is no longer current (for example, after an async step) still acts on the current AppObject. Before such a late call, check `ctl.app.isCurrent(this)`.

## INPUT_CLAIM's

A claim is useful when an existing `AppObject` temporarily changes what typing means.

An input claim makes input ownership a first-class controller concept. It separates two questions:

1. Who currently owns typed text?
2. What causes that ownership to change?

Today, ownership is implicit. `input-change` is broadcast. The menu filter, generative menu, and current `AppObject` can all react. `MixedLiveEdit` must disable one listener path, update UI flags, replace the input value, and restore everything later.

With claims, input events have one semantic destination:

```text
No claim
  → current AppObject input policy
  → filter, generative menu, or ordinary onInputChange

Active claim
  → claim.onChange
```

Raw input events can still be broadcast for diagnostics and input history. Only the semantic input route becomes exclusive.

While the lease exists:

- Input changes go to the lease.
- Filtering is suspended.
- Back releases the lease.
- A focus change releases the lease.
- The owning row can show its editing state.

When released, the input returns to its previous owner: the menu filter.

### Other input-claim cases

#### Search within the current screen

Suppose typing normally filters the action menu. The user activates “Find in document”.

```text
menu filtering
  → Find claims input
  → typing updates document matches
  → Back releases Find
  → previous menu query returns
```

The search owner supplies:

```typescript
value: {
  read: () => searchQuery,
  write: (value) => {
    searchQuery = value;
    highlightMatches(value);
  }
}
```

A dedicated search `AppObject` does not need a claim. The claim is useful when search is a temporary mode inside the current screen.

#### Command or action arguments

The user selects “Move to workspace…”. The input changes from menu filtering to destination entry:

```text
menu filtering
  → Move claims input
  → typing derives destination candidates
  → Enter performs the move
  → Back cancels
```

This needs more than the current claim API because it needs submit handling. A later claim contract could include `onSubmit`.

#### Inline date, number, or tag entry

A row can claim the input for an immediate draft:

```text
Date: 29 August 2026
  → activate
  → type “next Friday”
  → preview parsed value
  → leave row
```

The current claim supports simple live writes. It does not yet support validation, commit, and rollback. A transactional date editor should still use a child `AppObject`, unless claims gain explicit draft, submit, and cancel semantics.

#### Rename, label, URL, and metadata fields

This is the present LIVE_EDIT case. The input writes directly to one field while its claim exists.

Therefore, my earlier wording was too broad: claims can support these modes, but the current API fully supports only exclusive live input and restoration. Search is close. Command arguments and transactional date entry need additional lifecycle events.

## Styling

### CUSTOM_ROW_FOCUS

Oneput shows menu focus with a class. The class is the row's `class` plus `--focused`. A row with no `class` gets `oneput__menu-item--focused`, and the default CSS styles that only on a `button`.

A custom row, such as an INPUT_ROW that is a `div`, sets its own `class` and styles its own focus:

```ts
menuItem({ id: 'katex-preview-pane', type: 'vflex', class: 'katex-preview-pane', ... })
```

```css
.katex-preview-pane--focused {
  outline: 2px dashed color-mix(in srgb, currentColor 40%, transparent);
}
```

A custom `class` replaces `oneput__menu-item`, thus the row also loses the default row background.

## Appendix - INPUT_STATE_TERMS - three separate questions

COMMENT: this came from a discussion with opus 5.5 on CONTROLLED_PATTERN vs REACTIVE_PROPS after tidying how checkboxMenuItem was being used in KatexDemo (Oct-2026).

Three terms are easy to mix up. Each one answers a different question. Oneput
makes one choice for each.

### 1. Controlled vs uncontrolled: who owns the value?

- **Controlled**: the app state owns the value. The input only shows it. See
  CONTROLLED_PATTERN.
- **Uncontrolled**: the DOM owns the value. The app reads it when it needs it,
  for example on submit.

Oneput: **controlled** (`checkboxMenuItem`).

### 2. ONE_WAY One-way vs TWO_WAY two-way: does the input write back to the state by itself?

- **One-way**: data goes from state to input only. A user change comes back as
  an event, and the app decides what to write. In Oneput that event is the
  row's `action`.
- **Two-way**: the browser changes the input, and a binding writes the new value
  back to the state automatically, such as Svelte's `bind:checked` or Vue's
  `v-model`. The source must be writable (`get` / `set` / `subscribe`, as in a
  `Cell`). It needs no `preventDefault` and no deferred paint. But if the app
  refuses a write, it must set the input back from the state, because the
  browser has already changed it. Svelte's `bind:` with a setter that refuses
  has this problem.

Oneput: **one-way**. Controlled is always one-way. Two-way is close to
uncontrolled, with a write-back step added.

### 3. UPDATE_MECHANISM: how does the DOM follow the state?

This is the question that the other two terms do not cover.

- **REBUILD**: call `invalidate`. `menu()` runs again, and Svelte compares the
  new rows by id. Use this for the shape of the menu: which rows exist,
  preview content, filter results. See DEC_PULL.
- **PULL_OBJECT**: an `onMount` handler creates a small object on one node that
  subscribes to a source and `ctl.pull` and writes the DOM itself. Built-in
  rows no longer use this (`PullCheckbox` and `PullToggleValue` were removed);
  `onMount` remains as the escape hatch for custom DOM widgets. See
  PULL_OBJECT.
- **REACTIVE_PROPS**: active mechanism for Pull-backed rows (`pullReader.ts`,
  `FChild.svelte`, `Flex.svelte`). Pass a `Pull` directly to `textContent`,
  `htmlContent`, or any `attr` value (including TC39 signals via
  `signalSource(sig)`), and Svelte updates that DOM spot in place through
  `domSafety`. Used by `checkboxMenuItem` (in `source` mode) and
  `pullToggleMenuItem`. See REACTIVE_PROPS.

Questions 1 and 2 are about who may change the value. Question 3 is about how
the screen catches up. You can combine any answer to 3 with any answer to 1 or 2.
