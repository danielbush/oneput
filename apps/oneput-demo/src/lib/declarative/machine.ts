import { routerActions, type RouterActors } from './actions.js';

/**
 * The statechart of the declarative demo flow. It is only a router: it has no
 * views. Each screen is an invoked child. The root menu finishes with the demo
 * to open. Each demo returns to the root when it finishes. The caller gives
 * the child machines, so this module has no Oneput code at run time.
 */
export function createMachine(actors: RouterActors) {
  return routerActions(actors).createMachine({
    id: 'declarative-demo',
    initial: 'root',
    states: {
      root: {
        description: 'Show the root menu.',
        invoke: {
          id: 'root',
          src: 'rootMenu',
          onDone: [
            {
              guard: {
                type: 'choseSearch',
                params: ({ event }) => ({ choice: event.output })
              },
              target: 'search',
              description: 'Open declarative async search.'
            },
            {
              guard: {
                type: 'choseKatex',
                params: ({ event }) => ({ choice: event.output })
              },
              target: 'katex',
              description: 'Open the KaTeX demo.'
            }
          ]
        }
      },
      search: {
        description: 'Run declarative async search.',
        invoke: {
          id: 'search',
          src: 'asyncSearch',
          onDone: { target: 'root', description: 'Return to the root when search finishes.' }
        }
      },
      katex: {
        description: 'Run the declarative KaTeX demo.',
        invoke: {
          id: 'katex',
          src: 'katex',
          onDone: { target: 'root', description: 'Return to the root when KaTeX finishes.' }
        }
      }
    }
  });
}
