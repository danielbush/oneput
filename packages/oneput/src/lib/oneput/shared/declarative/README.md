# Declarative Oneput

Write a Oneput UI as an XState machine instead of calling `Controller` methods by hand. Each active state declares what should be on screen in `meta.view` (layout, slots, menu rows, input, focus, actions). Your app passes the running actor, its `sources` (functions or external reactive values), and its `layouts` to `appObjectActor` (or `attachAppObjectActor` when a parent machine owns the actor), then hands the returned `AppObject` to Oneput's `AppController`.

## Big picture: gather, resolve, plan, execute

Whenever the state machine transitions, a reactive signal changes, or Oneput fires an event (like opening the menu or rebinding keys), the adapter runs four steps:

1. **Gather & merge (`view/`)** — collect `meta.view` from each active state and merge parent into child.
2. **Resolve (`view/`)** — read `{ $from }` data sources and build the menu rows and layout params.
3. **Plan (`refresh/`)** — compare against what is already on screen and produce a plain `RefreshPlan`.
4. **Execute (`refresh/`)** — write only the changed pieces to Oneput's `Controller`.

## Key pieces

### Top level (entry points & built-ins)

- `appObjectActor.ts`: Wraps an actor as an `AppObject` (`appObjectActor` owns start/stop/back/exit; `attachAppObjectActor` lets a parent machine own lifecycle).
- `oneputEvents.ts`: Standard `OneputEvent` messages sent into the machine (`STARTED`, `BACK`, `INPUT_CHANGED`, `ITEM_FOCUSED`, `INPUT_FOCUS_CHANGED`, etc.).
- `signalSource.ts`: Adapts a `@oneput/signals` signal into a reactive `ReadableSource` (`get` + `subscribe`) for state outside the machine.
- `standardLayout.ts`: Ready-made `standardLayout(icons)` built on `StandardLayout` with a `status` slot.
- `standardRow.ts`: Ready-made row builders (`standardRow`, `infoRow`, `dividerRow`) for common menu items.

### `model/` — types and markers you declare with

- `ViewDef.ts`: Type of a state's `meta.view` (`ViewDef`, `ViewFor`) — layout, slots, shared params, menu, input, focus, and actions.
- `ViewRow.ts` & `RowBuilder.ts`: Menu row declaration (`ViewRow`) and builder helper (`rowBuilder`) that turns params into a `MenuItem`.
- `ViewLayout.ts`: Layout registration (`ViewLayout`, `viewLayout`) pairing typed `slots` with `create` and `params`.
- `Slot.ts`: Type markers (`slot<T>()` for static slots/params; `live<T>()` for row params that update in place without rebuilding the menu).
- `Readable.ts`: Marks an external reactive source (`readable`) so the adapter subscribes to it and tracks which parts of the view read it.
- `ViewSources.ts`: Typed registries (`slot`, `menu`, `menuItem`) and `ViewContext` (`bindingOf`) passed to source functions.
- `ViewSnapshot.ts`: Snapshot type contract (`ViewSnapshot`) and `DeclaredSlots` to catch misspelt slot names at compile time.

### `view/` — pure pipeline ("what should the screen show right now?")

- `gatherViews.ts` & `mergeViews.ts`: Collect `meta.view` from all active states shallowest-first and merge parent → child (child wins; `undefined` clears).
- `SourceReader.ts`: Reads `{ $from }` slot, param, and menu-list sources while recording which `readable` sources the menu depends on.
- `resolveRows.ts`: Looks up each row's builder (`default` if omitted), reads its params, and wires `send` to `activate`.
- `LivePull.ts`: Shared `Pull<T>` backing a `live<T>()` row param; caches the last good value if a read throws during render.
- `resolveView.ts`: Runs `gatherViews` → `mergeViews` → `SourceReader` → `resolveRows` and returns a `Result<ResolvedView, ViewError>`.

### `refresh/` — stateful bridge ("what changed, and what do we tell `Controller`?")

- `connectActor.ts`: Connects `AppObject` hooks (`onStart`, `onBack`, `onInputChange`, etc.) to `actor.send` and a `Refresher`.
- `watchRefreshes.ts`: Provides `AppObject.watch` subscriptions for actor snapshots, `menu-open-change`, `bindings-change`, and all `readable` sources.
- `Refresher.ts`: Tracks what was last shown, decides full refresh vs. value-only update, and drives resolve → plan → execute.
- `planRefresh.ts` & `planValues.ts`: Pure planners that diff the next view or values against `Shown` state and output a `RefreshPlan` (no `Controller` writes).
- `executePlan.ts`: Dumb executor that writes a `RefreshPlan` to `Controller` in order (layout → flags → params → input → menu → focus).

## Three update tiers (tiny trace)

Suppose a search view shows a `status` slot, a `query` input, and rows with a `live<string>()` `badge` param:

1. **Full refresh** — Machine transitions (e.g. `idle` → `loading`) or a `readable` used by `menu.$from` / a `slot` row param changes → `Refresher.refresh()` → `resolveView` → `planRefresh` → `executePlan` updates layout, menu rows, actions, and focus.
2. **Value-only update** — A `readable` used only by a layout `slot`, `placeholder`, `inputValue`, or `can` guard changes (same snapshot) → `Refresher.refreshValues()` → `planValues` → `executePlan` updates only changed layout params or input text, leaving menu and focus untouched.
3. **In-place `live<T>()` update** — A `readable` wired into a `live()` row param changes → Svelte reads its `LivePull` directly to patch that row's DOM in place with no menu rebuild (`planValues` only runs `checkLive()` to report errors and refreshes `Send` if needed).

## Where to read next

- Edge-case contracts (focus ownership, lifecycle, error handling): [`appObjectActor.ts`](./appObjectActor.ts) and module JSDoc in [`refresh/`](./refresh/Refresher.ts).
- Example machine: `apps/oneput-demo/src/lib/shared/katexDeclarative/`.
- Tests: `__tests__/`, `view/__tests__/`, and `refresh/__tests__/` (`*.test.ts` and type tests `*.test.types.ts`).
