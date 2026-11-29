// Controllers
export { Controller } from './oneput/controllers/controller.js';
export type { RootAppExit } from './oneput/controllers/AppController.js';

// Types
export type * from './oneput/types.js';
export type * from './oneput/lib/bindings.js';
export type * from './oneput/lib/icons.js';
export type * from './oneput/lib/builder.js';

// Lib
export * as utils from './oneput/lib/utils.js';
export * as bindings from './oneput/lib/bindings.js';
export { KeyEventBindings } from './oneput/lib/bindings.js';
export { mountSvelte, randomId } from './oneput/lib/utils.js';
export { registerIcon, registerIcons, checkIconGeometry } from './oneput/lib/icons.js';
export { DOMUpdater } from './oneput/lib/DOMUpdater.js';
export {
  cell,
  currentValue,
  isPull,
  notifier,
  type Cell,
  type MaybePull,
  type Notifier,
  type Pull,
  type Subscribable
} from './oneput/lib/pull.js';
export {
  ActionProvider,
  type ActionProviderEntries,
  type ActionProviderEntry,
  type ActionProviderMenuItem,
  type AppActionProvider
} from './oneput/lib/ActionProvider.js';
export {
  FlexChildBuilder,
  hflex,
  vflex,
  fchild,
  menuItem,
  icon,
  spacer,
  iconButton,
  button,
  divider
} from './oneput/lib/builder.js';

// Shared
// This is exposed under shared/ as individual paths -- see "exports" in package.json.
export { routeApp } from './oneput/shared/routing/routeApp.js';

export type { IconDefinition, IconNode } from './oneput/lib/icons.js';

export { renderMessage, type Message } from './oneput/shared/ui/Message.js';
