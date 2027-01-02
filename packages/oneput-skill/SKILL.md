---
name: oneput
description: "Guide for building Oneput command-bar interfaces. Use when creating AppObjects, declaring key bindings with when conditions, building menus with stdMenuItem, defining UI layouts with Flex/FChild, or wiring up the Controller. Covers the AppObject lifecycle, bindings system, menu system, and UI areas."
---

# Building Oneput Interfaces

## Overview

Oneput is a command-bar UI system — an input with a dropdown menu for building shell-like interfaces in web apps. This skill teaches the patterns for building with it.

The main building blocks:

- **Controller** — the central API; composes sub-controllers for keys, menu, input, ui, app
- **AppObject** — a screen or state in a navigable stack
- **Bindings** — keyboard shortcuts with `when` conditions
- **Menu items** — built with `stdMenuItem` and friends
- **UI layout** — flex-based skeleton with named areas

## Startup

`<OneputController run={run} />` calls `run(ctl)` one time, when it mounts. `run` must start the app:

- Stack mode: call `ctl.app.run(appObject)`.
- Routed mode: start your router.

`OneputController` ignores the return value of `run`. It does not run a returned `AppObject`. TypeScript does not find this error, because it accepts `() => AppObject` where `() => void` is expected.

```typescript
const run = (ctl: Controller) => {
  ctl.app.run(MyScreen.create(ctl));
};
```

## AppObject Pattern

An AppObject represents a screen. AppObjects form a stack — `ctl.app.run()` pushes, `ctl.app.exit()` pops. `ctl.app.exitToRoot(payload?)` exits all children and resumes only the stack root with `{ payload }`. It does nothing at the root. The root is the routed AppObject only when routing started there.

```typescript
import type { AppObject, Controller } from "@oneput/oneput";
import { stdMenuItem } from "@oneput/oneput/shared/ui/menuItems/stdMenuItem.js";

export class MyScreen implements AppObject {
  static create(ctl: Controller) {
    return new MyScreen(ctl);
  }

  constructor(private ctl: Controller) {}

  // Initial layout configuration is applied before onStart.
  layout = {
    params: { menuTitle: "My Screen" },
  };

  onStart = () => {};

  // Optional: called when a child AppObject exits back to this one.
  onResume = (result?: { payload?: unknown }) => {};

  // Optional: cleanup when this AppObject exits.
  onExit = () => {};

  // Declare actions with optional key bindings.
  actions = {
    DO_THING: {
      action: (ctl: Controller) => {
        /* ... */
      },
      binding: {
        bindings: ["$mod+d"],
        description: "Do the thing",
        when: { menuOpen: false },
      },
    },
  };

  // Declarative menu — the system calls setMenu for you.
  menu = () => ({
    id: "main",
    items: [
      stdMenuItem({
        id: "do-thing",
        textContent: "Do the thing...",
        left: (b) => [b.icon("SomeIcon")],
        action: () => {
          /* ... */
        },
      }),
    ],
  });
}
```

### Lifecycle

1. `onStart()` — called when the AppObject takes control
2. `onResume(result?)` — optionally called when a child exits back to this one
3. `onExit()` — cleanup when this AppObject exits

If `onResume` is not defined, no lifecycle hook runs when a child exits. The
controller still restores declared settings, layout, menu, and actions.

Menu lifecycle hooks receive resolved menu state:

- `onMenuOpenChange({ open })` — the menu opened or closed
- `onMenuUpdate({ cause, menuId, menuItem, index })` — displayed rows or the current item changed; `cause` is `set-menu`, `invalidate`, `input-change`, or `open`
- `onMenuItemFocus({ menuId, menuItem, index, cause })` — synthetic focus changed

When the menu opens, these hooks run in the order shown above.

### Refresh from a model (`watch` / `onRefresh`)

Declare the models the AppObject shows. A model is anything with
`subscribe(onChange) => unsubscribe`. By default, keep the model's state in a
private Svelte store (`svelte/store`, plain JS): each `set` / `update` is the
notification. A hand-written `notifier()` or another library also works.
Actions and typing only change the model. Oneput does the rest.

```typescript
class Editor implements AppObject {
  constructor(
    private ctl: Controller,
    private model: Model,
  ) {}

  // A function, like `menu`: it runs after the constructor sets `this.model`.
  watch = () => [this.model];

  // Only imperative UI that Oneput cannot derive. Read the model; do not change it.
  onRefresh = () => {
    if (this.model.current.error) this.ctl.notify(this.model.current.error);
    else this.ctl.clearNotifications();
  };
}
```

Oneput subscribes after `onStart` / `onResume` and unsubscribes on suspend and
exit. Notifies in one turn give one refresh. A refresh calls `onRefresh`, then
`ctl.ui.invalidate()`, `ctl.menu.invalidate({ focusBehaviour: 'none' })`, and
re-reads `actions` when it is a function. It also refreshes once after each
start and resume.

### Navigation

```typescript
// Push a new AppObject onto the stack
ctl.app.run(ChildScreen.create(ctl));

// Replace the current screen without pushing it onto the stack
ctl.app.replace(NextScreen.create(ctl));

// Choose the next main screen after an exit with no parent
ctl.app.setOnRootExit(({ app, payload }) => {
  // Send an event to your navigation coordinator here.
});
// exit() with no parent calls this callback to choose the next app.
// replace(nextApp) starts nextApp directly without calling this callback.
// The callback stays registered when an app starts, is replaced, or resumes.
// Pass undefined to remove it.

// Pop back (child returns to parent)
ctl.app.exit();
ctl.app.exit({ payload: someData }); // with data

// Override the back action
ctl.app.setOnBack(() => {
  /* custom back */
});

// Trigger back
ctl.app.goBack();

// An AppObject that handles Back (setOnBack / onBack) decides when to exit().
// Report its own levels so a root AppObject shows the Back row correctly:
hasBackLevel = () => this.path !== "/";
// ctl.app.canGoBack(): true with a parent or root-exit handler; otherwise
// hasBackLevel.
```

### Routing from a state machine

`createActorRouter` shows the AppObject for each state of an XState actor.
Oneput does not depend on XState. Give an actor that is not started.

```typescript
import { createActorRouter } from "@oneput/oneput/shared/routing/xstate/actorRouter.js";

const router = createActorRouter(createActor(machine), (ctl, send) => ({
  welcome: () => Welcome.create(ctl, send),
  form: { editing: () => Form.create(ctl, send) }, // nested states
}));

// The router stops itself when Oneput is destroyed.
router.start(ctl);
```

- `send` sends an event to the actor, with the actor's event types.
- `stop()` stops the routing and the actor. You cannot start them again.
- If `start` fails, it stops the router and throws the error.
- Routed AppObjects send events and do not call `exit()`.

`routeApp` and `routeByState` (the layers under `createActorRouter`) take
`{ onError: (error) => appObject }` as a last argument. It shows that AppObject
when the route cannot be made (or `routeByState`'s actor fails), and routing
resumes when a route can be made again.

### Declarative UI from a state machine

Instead of writing an AppObject by hand, describe the screen in the states of an
XState machine. Each active state sets its view in `meta.view`: layout, menu
rows, input, focus and actions. `appObjectActor(ctl, actor, sources, layouts)`
turns an actor into an AppObject. Use `attachAppObjectActor` when a parent
machine owns the actor.

- Use XState for modes and structure. Keep data that changes often (a live
  preview, a counter, a toggle) in `@oneput/signals`, outside the XState
  context. Typing then does not rebuild the menu, rebind keys or reset focus.
- Give a signal to a view with `signalSource(signal)`. A source is any object
  with `get` and `subscribe`; no wrapper is needed.
- Declare each row builder param as `slot<T>()` or `live<T>()`. A `slot` is read
  once, and a change to its source rebuilds the menu. A `live` param receives a
  `Pull<T>` (or a plain `T` for a literal), and only that row updates. Pass it on
  to a prop that accepts `Pull`. Do not read it inside `build`.
- A source that only feeds a layout slot, the placeholder, the input text or a
  guard updates just those values. The menu stays.
- Do not read a source inside a source function or row builder. Name it with
  `{ $from }` in the view, or take it as a `live` param.
- Do not call `ctl.app.exit()` from an attached actor. The parent machine decides.

## Bindings Pattern

Each binding declares `when` conditions controlling when it fires.

### `when.menuOpen`

- `true` — only active when menu is open
- `false` — only active when menu is closed
- `undefined` (or omitted) — always active

### Types

```typescript
// Full binding with action callback (used by KeysController)
type KeyBinding = {
  action?: (c: Controller) => void;
  description: string;
  bindings: string[]; // tinykeys format: "$mod+Shift+k", "Enter"
  when?: { menuOpen?: boolean };
};

// Binding info without action (used in AppObject.actions)
type ActionBinding = {
  description: string;
  bindings: string[];
  when?: { menuOpen?: boolean };
};

// Dictionary of actionId → KeyBinding
type KeyBindingMap = { [actionId: string]: KeyBinding };
```

### Setting bindings

```typescript
// Set default bindings (restored on AppObject exit)
ctl.keys.setDefaultBindings(bindings);

// Merge additional bindings with defaults (for AppObject actions).
// Default bindings (menu nav, open/close, etc.) remain active.
// Warns if an action ID conflicts with a default.
ctl.keys.setBindings(bindings);

// Fully replace all bindings — defaults are NOT included.
// Returns a callback that restores the previous bindings.
// Use for modals (Alert/Confirm) that need exclusive key control.
const restore = ctl.keys.replaceBindings(modalBindings);
restore(); // restores previous bindings

// Restore to just the defaults
ctl.keys.resetBindings();
```

### Declaring via AppObject.actions

The preferred way. Bindings are automatically registered when the AppObject starts:

```typescript
actions = {
  NAVIGATE_DOWN: {
    action: (ctl) => {
      /* ... */
    },
    binding: {
      bindings: ["$mod+j", "ArrowDown"],
      description: "Navigate down",
      when: { menuOpen: false },
    },
  },
};
```

The same key can be bound to different actions under different `when` conditions. For example, `$mod+j` navigates down when the menu is closed but focuses the next menu item when it's open.

## Menu Pattern

### stdMenuItem

The main menu item builder. Supports left/right/bottom sections via `FlexChildBuilder`.

```typescript
import { stdMenuItem } from "@oneput/oneput/shared/ui/menuItems/stdMenuItem.js";

stdMenuItem({
  id: "my-item",
  textContent: "Main label",

  // Left section (usually an icon)
  left: (b) => [b.icon("IconName")],

  // Right section (badges, icons, etc.)
  right: (b) => [b.icon("ChevronRight")],

  // Optional key chord in the right section (`oneput__kbd`)
  bindingHint: "$mod+Enter",

  // Optional bottom section (secondary text)
  bottom: {
    textContent: "Additional info",
  },

  // Action when selected
  action: () => {
    /* ... */
  },
});
```

### FlexChildBuilder methods

The `b` parameter in `left`, `right`, and `bottom` builders:

- `b.icon(name)` — render a registered icon
  - Register geometry with `registerIcons({ ChevronDown })` from Lucide, or
    `registerIcon(name, geometry)`. Geometry is checked and copied. SVG strings
    and element factories are refused. Invalid icons use a fixed fallback.
- `b.fchild({ textContent, htmlContent, classes, ... })` — general flex child
  Plain strings stay text. `htmlContent` requires `SafeHtml` from
  `sanitiseHtml(input, 'display' | 'ui')` in `@oneput/safe-html`.
  Use `.unwrapOr(null)` to show a fixed unavailable state on failure.
- `b.iconButton(name, { title, onClick })` — clickable icon
- `b.button({ title, onClick })` — text button
- `b.spacer()` — invisible spacer

Pass `false` as an array element to conditionally exclude items:

```typescript
right: (b) => [
  count > 1 && b.fchild({ textContent: `(${count})` }),
  b.icon("ChevronRight"),
];
```

### Other menu item types

```typescript
import { checkboxMenuItem } from "@oneput/oneput/shared/ui/menuItems/checkboxMenuItem.js";
import { infoMenuItem } from "@oneput/oneput/shared/ui/menuItems/infoMenuItem.js";
import { errorMenuItem } from "@oneput/oneput/shared/ui/menuItems/errorMenuItem.js";
import { toggleMenuItem } from "@oneput/oneput/shared/ui/menuItems/toggleMenuItem.js";
import { pullToggleMenuItem } from "@oneput/oneput/shared/ui/menuItems/pullToggleMenuItem.js";

// Checkbox with label. The box follows `source`. If you rebuild the
// menu after each change, give `checked: boolean` instead of `source`.
checkboxMenuItem({
  id: "toggle",
  textContent: "Enable feature",
  source: { get: () => this.enabled },
  action: (_, checked) => {
    this.enabled = checked;
  },
});

// Non-interactive info display; `detail` is optional
infoMenuItem({ id: "info", msg: "Status message", detail: "More text", icon: "Info" });

// Error with a copy button. It copies `msg` and `detail` to the clipboard.
// Give `clipboard: Clipboard.createNull()` (shared/lib/Clipboard.js) in tests.
errorMenuItem({
  id: "error",
  msg: "Could not save",
  detail: error.stack,
  icon: "CircleAlert",
  copyIcon: "Copy",
});

// Cycle named values. Rebuild after onToggle so the label can paint
// (`menu()` + `invalidate`, or `setMenu`).
toggleMenuItem({
  id: "visibility",
  label: "Neighbors",
  values: ["Hidden", "Shown"],
  index: 1,
  onToggle: () => {
    /* update state, then invalidate or setMenu */
  },
});

// Same row, but the value follows `source`. Use when the menu must not rebuild.
pullToggleMenuItem({
  id: "visibility",
  label: "Neighbors",
  values: ["Hidden", "Shown"],
  source: { get: () => this.visibilityIndex },
  onToggle: (index) => {
    this.visibilityIndex = index;
  },
});
```

### Live-edit rows

A live-edit row uses the shared Oneput input to edit the value represented by
the row. Give the input one owner at a time via an **input claim**:

- If the whole menu is editable, set `enableFilter: false` and use
  `FocusedMenuLiveEdit` (`shared/behaviors/liveEdit/`). Rows claim on menu
  focus via `MenuItem.onFocus` (no activate action). Safe only when filtering
  is off.
- In a mixed filtered menu, use `MenuLiveEdit`. `liveEdit.item()` / `bind()` /
  `field()` claim on activate with a release policy (Back, focus leave, owner
  removed). Activate again, move focus, or back releases the claim and
  restores the previous filter query by default (`resumePrevious: 'restore'`).
- Set `clearInputAfterAction: false` so activate does not clear the claimed
  value.
- Do not use claim-on-focus in a filtered mixed menu: open, filter, pointer
  hover, and invalidate can steal the input. If you must, filter
  `MenuItemFocusCause` and claim only on `keyboard`.
- Use a child editor AppObject when the field needs multiline input,
  validation, or explicit commit and cancel behavior.

### Focus style for custom rows

Oneput adds `<class>--focused` to the row with menu focus, where `<class>` is
the row's `class` (default `oneput__menu-item`). The default CSS styles only
`button.oneput__menu-item--focused`. For a custom row (for example a `div`
preview pane), set `class: 'my-row'` and style `.my-row--focused` in the app's
CSS.

### Multiline input next to menu controls (INPUT_ROW)

To keep menu focus on and still let `Enter` write newlines in a textarea, give
the input its own focusable row with no `action`. `Enter` on that row falls
through to the textarea. Keep focus in step with the AppObject `onMenuItemFocus` hook (filter
`cause === 'keyboard'`), `ctl.input.focus()` / `blur()` and
`ctl.input.subscribeFocusChange`.

### Pull rows: display without a rebuild

`checkboxMenuItem` (with `source`) and `pullToggleMenuItem` read a `Pull`, so
the tick or the value changes without `invalidate` or `setMenu`. The row reads
`source.get()` on render, after its own click, and when `source` notifies.

```typescript
type Pull<T> = {
  get: () => T;
  subscribe?: (onChange: () => void) => () => void;
};
```

Rules:

- `get` must read live state. A value copied at `menu()` time changes only on a
  rebuild.
- Your `action` / `onToggle` must make the write visible to `get()` before it
  returns.
- Add `subscribe` when a write from somewhere else must move this row: a
  keyboard action bound to the same flag, or a second row on the same state.
  An `invalidate` in your own action does not need it.
  `cell(initial)` from `@oneput/oneput` gives you `get` / `set` / `subscribe`;
  `notifier()` gives you the change signal alone.
- Keep `invalidate` for what a rebuild is for: which rows exist, preview
  content, filter results.
- Both toggle rows render as label in the title, value on the right
  (`oneput__toggle-value`). Only the value follows `source`, so the title stays
  filterable.

### Pull values in `textContent`, `htmlContent`, and `attr`

`b.fchild` and `stdMenuItem` accept a `Pull` for `textContent`, `htmlContent`, or
any individual attribute inside `attr`. `b.hflex`, `b.vflex`, and `menuItem`
accept a `Pull` for any attribute inside `attr`. Elements update in place
without rebuilding the menu:

```typescript
const status = cell("Saved");
const busy = cell(false);

b.fchild({ tag: "button", textContent: status, attr: { disabled: busy } });
```

- If the `Pull` has no `subscribe`, call `ctl.pull.notify()` after changing its backing state.
- Menu rebuilds can swap in a new `Pull` on the same row `id`; the element switches to the new one.
- Event handlers (`onclick`, etc.) must be plain functions, not `Pull`s.
- Resolved values still pass through `domSafety` (`checkedElement` / `checkedRichContent`) on every update.
- Filters search a `Pull`'s current text without highlighting it (so highlights don't mask later updates).
- Don't use `this` inside an object-literal `Pull`'s `get`/`subscribe` (menu items live in Svelte `$state` proxies); close over local variables instead.

### Setting menus programmatically

```typescript
ctl.menu.setMenu({
  id: "my-menu",
  focusBehaviour: "first", // 'first' | 'last' | 'none' | 'last-action,first'
  items: [
    /* ... */
  ],
});

ctl.menu.openMenu();
ctl.menu.closeMenu();
```

`'last-action,first'` (the default) focuses the last item picked in a menu with the same menu ID, also on a new screen from the same parent (for example, after a route change). Give distinct menu IDs to the screens of one parent.

## Controller Sub-controllers

```typescript
// Menu
ctl.menu.openMenu()
ctl.menu.closeMenu()
ctl.menu.setMenu({ id, items, focusBehaviour? })
ctl.menu.focusNextMenuItem()
ctl.menu.focusPreviousMenuItem()
ctl.menu.doMenuAction()

// Input
ctl.input.setInputValue(val)
ctl.input.getInputValue()
ctl.input.setPlaceholder(msg?)
ctl.input.focusInput()
ctl.input.blur()
ctl.input.isFocused
ctl.input.subscribeFocusChange((focused) => ...)  // returns unsubscribe
ctl.input.runSubmitHandler()

// Keys
ctl.keys.setDefaultBindings(bindings)
ctl.keys.setBindings(bindings)       // merges with defaults
ctl.keys.replaceBindings(bindings)   // full replace (modals), returns restore callback
ctl.keys.resetBindings()
ctl.keys.getDefaultBindings()
ctl.keys.getCurrentBindings()

// UI
ctl.ui.update({ params?, flags? })  // params: patch the current AppObject's params
ctl.ui.setParams(params)            // replace the current AppObject's params
ctl.ui.setInputUI({ left?, right?, outerLeft?, outerRight? })

// App
ctl.app.run(appObject)
ctl.app.replace(appObject)
ctl.app.setOnRootExit(handler?)
ctl.app.exit(result?)
ctl.app.exitToRoot(payload?)
ctl.app.goBack()
ctl.app.setOnBack(fn)

// Convenience
ctl.notify(message, { duration? })
ctl.alert({ message, additional })
ctl.confirm({ message, additional? })
```

## UI Layout

Oneput's visual structure is a flex-based skeleton:

```
.oneput__container
  .oneput__menu-area        — dropdown menu (header, items, footer)
  .oneput__inner-area       — content between menu and input
  .oneput__input-area       — input with left/right slots
  .oneput__outer-area       — content below input
```

### Updating layout

Initial layout configuration belongs in the AppObject `layout` field:

```typescript
layout = {
  layout: Layout.create,
  params: { menuTitle: "Title" },
};
```

If the AppObject does not provide `layout.layout`, it inherits the active parent
layout. Each `run` or `replace` gives the AppObject its own layout params: the
declared `params`. If it declares none, `run` copies the parent's current params
and `replace` copies the params of the AppObject it replaces. When a child exits, the
parent shows its own params again.

Use `ctl.ui.update` for layout changes during the life of the AppObject. Its
`params` are merged into the current AppObject's params. Use
`ctl.ui.setParams(params)` to replace them all:

```typescript
ctl.ui.update({
  params: { menuTitle: "Title" },
  flags: {
    enableModal: true, // show modal overlay
    enableKeys: true, // enable/disable key dispatch
    enableMenuOpenClose: true, // enable/disable menu toggle
  },
});
```

### Input UI slots

```typescript
ctl.ui.setInputUI({
  right: hflex({
    id: "input-right",
    children: (b) => [
      b.fchild({
        onMount: (node) => {
          /* mount component */
        },
      }),
    ],
  }),
});
```
