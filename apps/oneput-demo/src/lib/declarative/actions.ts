import { setup } from 'xstate';
import type { createAsyncSearchMachine } from '../shared/asyncSearchDeclarative/machine.js';
import type { createKatexMachine } from '../shared/katexDeclarative/machine.js';
import type { rootMenu } from './apps/rootMenu.js';

export type RouterActors = {
  rootMenu: typeof rootMenu.machine;
  asyncSearch: ReturnType<typeof createAsyncSearchMachine>;
  katex: ReturnType<typeof createKatexMachine>;
};

/** XState setup for the declarative demo router: child actors and route guards. */
export function routerActions(actors: RouterActors) {
  return setup({
    actors,
    guards: {
      choseSearch: (_, params: { choice: string }) => params.choice === 'search',
      choseKatex: (_, params: { choice: string }) => params.choice === 'katex'
    }
  });
}
