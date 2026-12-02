import type { ManagedRuntime } from 'effect';
import { assertEvent } from 'xstate';
import { modelPickerActions } from './actions.js';
import type { ModelInfo, ModelService } from '../../../service/ModelService.js';

/**
 * Load the models of `input.provider` with the Effect {@link ModelService} on
 * `runtime`, then let the user pick one. The output is the picked model, or
 * `undefined` after Back.
 *
 * A defect goes to `failed`; typed failures are in `onDone`.
 * `loading` invokes `loadModels` (see `fromEffect`). Back, or any other exit
 * from `loading`, stops the actor and so interrupts the Effect fiber.
 */
export function createModelPickerMachine(
  runtime: ManagedRuntime.ManagedRuntime<ModelService, never>
) {
  return modelPickerActions(runtime).createMachine({
    id: 'model-picker',
    description: 'Load the models of a provider with Effect and pick one.',
    initial: 'loading',
    context: ({ input }) => ({ provider: input.provider, models: [], message: '' }),
    // XState types the output of a final state as `unknown` here.
    output: ({ event }) => event.output as ModelInfo | undefined,
    meta: {
      view: {
        layout: 'standard',
        params: { menuTitle: { $from: 'title' } },
        menu: { id: 'model-picker' },
        settings: { enableFilter: true, enableInputElement: true }
      }
    },
    on: {
      BACK: { target: '.done', description: 'Leave the demo. A pending load is interrupted.' }
    },
    states: {
      loading: {
        description: 'Run listModels for the provider and wait for its result.',
        meta: {
          view: {
            params: { busy: true },
            slots: { status: 'Loading...' },
            menu: { items: [] }
          }
        },
        invoke: {
          src: 'loadModels',
          input: ({ context }) => ({ provider: context.provider }),
          onDone: [
            {
              guard: {
                type: 'modelsLoaded',
                params: ({ event }) => ({ result: event.output })
              },
              target: 'loaded',
              actions: { type: 'storeResult', params: ({ event }) => ({ result: event.output }) },
              description: 'Show the models.'
            },
            {
              guard: {
                type: 'providerUnavailable',
                params: ({ event }) => ({ result: event.output })
              },
              target: 'unavailable',
              actions: { type: 'storeResult', params: ({ event }) => ({ result: event.output }) },
              description: 'The provider did not answer: offer a retry.'
            },
            {
              guard: {
                type: 'providerRejected',
                params: ({ event }) => ({ result: event.output })
              },
              target: 'rejected',
              actions: { type: 'storeResult', params: ({ event }) => ({ result: event.output }) },
              description: 'The provider refused: show why.'
            }
          ],
          onError: {
            target: 'failed',
            description: 'A defect or a failed layer build: show an unexpected error.'
          }
        }
      },
      loaded: {
        description: 'Show one row for each model.',
        meta: { view: { slots: { status: 'Pick a model' }, menu: { $from: 'models' } } },
        on: {
          PICK_MODEL: { target: 'chosen', description: 'Finish with the picked model.' }
        }
      },
      unavailable: {
        description: 'Show that the provider did not answer, with a retry row.',
        meta: {
          view: {
            slots: { status: '⚠️ Unavailable' },
            menu: {
              items: [
                {
                  id: 'retry',
                  params: { text: 'Retry', detail: { $from: 'errorMessage' }, icon: 'RefreshCw' },
                  send: { type: 'RETRY' }
                }
              ]
            }
          }
        },
        on: { RETRY: { target: 'loading', description: 'Load the models again.' } }
      },
      rejected: {
        description: 'Show why the provider refused. A retry does not help, so only Back.',
        meta: {
          view: {
            slots: { status: '⚠️ Rejected' },
            menu: {
              items: [
                {
                  id: 'rejected-message',
                  build: 'info',
                  params: { text: { $from: 'errorMessage' }, icon: 'CircleX' }
                }
              ]
            }
          }
        }
      },
      failed: {
        description: 'Show an unexpected error. Only Back leaves.',
        meta: {
          view: {
            slots: { status: '⚠️ Failed' },
            menu: {
              items: [
                {
                  id: 'unexpected-error',
                  build: 'info',
                  params: { text: 'Unexpected error', icon: 'CircleX' }
                }
              ]
            }
          }
        }
      },
      chosen: {
        type: 'final',
        description: 'The user picked a model.',
        output: ({ event }) => {
          assertEvent(event, 'PICK_MODEL');
          return event.model;
        }
      },
      done: { type: 'final', description: 'The user left with no model.' }
    }
  });
}
