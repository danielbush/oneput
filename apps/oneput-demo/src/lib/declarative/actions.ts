import { setup } from 'xstate';
import type { createMachine as createAsyncSearchMachine } from '../shared/asyncSearchDeclarative/machine.js';
import type { createMachine as createModelPickerMachine } from './apps/modelPicker/machine.js';
import type { createMachine as createKatexMachine } from '../shared/katexDeclarative/machine.js';
import type { rootMenu } from './apps/rootMenu.js';

export type RouterActors = {
  rootMenu: typeof rootMenu.machine;
  asyncSearch: ReturnType<typeof createAsyncSearchMachine>;
  katex: ReturnType<typeof createKatexMachine>;
  modelPicker: ReturnType<typeof createModelPickerMachine>;
};

/** XState setup for the declarative demo router: child actors and route guards. */
export function createActions(actors: RouterActors) {
  return setup({
    actors,
    guards: {
      choseSearch: (_, params: { choice: string }) => params.choice === 'search',
      choseKatex: (_, params: { choice: string }) => params.choice === 'katex',
      choseModelsAnthropic: (_, params: { choice: string }) => params.choice === 'modelsAnthropic',
      choseModelsOffline: (_, params: { choice: string }) => params.choice === 'modelsOffline',
      choseModelsBadKey: (_, params: { choice: string }) => params.choice === 'modelsBadKey'
    }
  });
}
