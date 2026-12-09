# Declarative Oneput

Write a Oneput UI as an XState machine instead of calling `Controller` methods by hand. Each active state declares what should be on screen in `meta.view` (layout, slots, menu rows, input, focus, actions). Your app passes the running actor, its `sources` (functions or external reactive values), and its `layouts` to `appObjectActor` (or `attachAppObjectActor` when a parent machine owns the actor), then hands the returned `AppObject` to Oneput's `AppController`.

## Big picture: gather, resolve, plan, execute

Whenever the state machine transitions, a reactive signal changes, or Oneput fires an event (like opening the menu or rebinding keys), the adapter runs four steps:

1. **Gather & merge (`view/`)** — collect `meta.view` from each active state and merge parent into child.
2. **Resolve (`view/`)** — read `{ $from }` data sources and build the menu rows and layout params.
3. **Plan (`refresh/`)** — compare against what is already on screen and produce a plain `RefreshPlan`.
4. **Execute (`refresh/`)** — write only the changed pieces to Oneput's `Controller`.

## Key pieces

- **`appObjectActor.ts`** — the entry point. Wraps an XState actor as an `AppObject` (`appObjectActor` owns start/stop/back/exit; `attachAppObjectActor` lets a parent machine own lifecycle).
- **`model/`** — the data shapes and markers you declare views with (`ViewDef`, `ViewSources`, `slot`/`live`, `ReadableSource`).
- **`view/`** — pure pipeline (`resolveView.ts`) that gathers active states' `meta.view`, merges parent into child, reads `{ $from }` sources, and returns a `ResolvedView`.
- **`refresh/`** — stateful bridge (`Refresher.ts`) that watches the actor and reactive sources, runs pure planners (`planRefresh` / `planValues`) to build a `RefreshPlan`, and applies it with `executePlan`.

## Three update tiers (tiny trace)

Keep per-keystroke or frequently changing data (such as live previews, counters, or toggles) in `@oneput/signals` outside XState context and bind it with `live<T>()` row params: it flows straight from `Signal` to `LivePull` to Svelte's DOM, skipping menu rebuilds, key rebinding, and focus resets. Use XState for modes and structural transitions.

In a `rowBuilder`, each param is marked as either **`slot<T>()`** (read once as a static value; if its source changes, the menu rebuilds) or **`live<T>()`** (passed as a `LivePull<T>` so Svelte patches that row's DOM in place).

Suppose a search view shows a `status` slot, a `query` input, and rows with a `live<string>()` `badge` param:

1. **Full refresh** — Machine transitions (e.g. `idle` → `loading`) or a readable source used by `menu.$from`, `menu.footer` or a static `slot<T>()` row param changes → `Refresher.refresh()` → `resolveView` → `planRefresh` → `executePlan` updates layout, menu rows, actions, and focus.
2. **Value-only update** — A readable source used only by a layout `slot`, `placeholder`, `inputValue`, or `can` guard changes (same snapshot) → `Refresher.refreshValues()` → `planValues` → `executePlan` updates only changed layout params or input text, leaving the menu untouched. Focus moves only after a command, or off a row that a `live()` param disabled.
3. **In-place `live<T>()` update** — A readable source wired into a `live()` row param changes → Svelte reads its `LivePull` directly to patch that row's DOM in place with no menu rebuild (`planValues` only runs `checkLive()` to report errors and refreshes `Send` if needed).

## Where to read next

- Edge-case contracts (focus ownership, lifecycle, error handling): [`appObjectActor.ts`](./appObjectActor.ts) and module JSDoc in [`refresh/`](./refresh/Refresher.ts).
- Example machine: `apps/oneput-demo/src/lib/shared/katexDeclarative/`.
- Tests: `__tests__/`, `view/__tests__/`, and `refresh/__tests__/` (`*.test.ts` and type tests `*.test.types.ts`).
