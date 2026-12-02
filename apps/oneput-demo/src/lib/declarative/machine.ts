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
            },
            {
              guard: {
                type: 'choseModelsAnthropic',
                params: ({ event }) => ({ choice: event.output })
              },
              target: 'modelsAnthropic',
              description: 'Open the Model picker demo for anthropic.'
            },
            {
              guard: {
                type: 'choseModelsOffline',
                params: ({ event }) => ({ choice: event.output })
              },
              target: 'modelsOffline',
              description: 'Open the Model picker demo for offline-provider.'
            },
            {
              guard: {
                type: 'choseModelsBadKey',
                params: ({ event }) => ({ choice: event.output })
              },
              target: 'modelsBadKey',
              description: 'Open the Model picker demo for bad-key-provider.'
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
      },
      modelsAnthropic: {
        description: 'Run the Model picker demo with a provider that loads.',
        invoke: {
          id: 'models',
          src: 'modelPicker',
          input: { provider: 'anthropic' },
          onDone: { target: 'root', description: 'Return to the root when the demo finishes.' }
        }
      },
      modelsOffline: {
        description: 'Run the Model picker demo with an unavailable provider.',
        invoke: {
          id: 'models',
          src: 'modelPicker',
          input: { provider: 'offline-provider' },
          onDone: { target: 'root', description: 'Return to the root when the demo finishes.' }
        }
      },
      modelsBadKey: {
        description: 'Run the Model picker demo with a provider that rejects the key.',
        invoke: {
          id: 'models',
          src: 'modelPicker',
          input: { provider: 'bad-key-provider' },
          onDone: { target: 'root', description: 'Return to the root when the demo finishes.' }
        }
      }
    }
  });
}
