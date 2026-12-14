import type { ViewFor } from '@oneput/oneput/shared/declarative/model/ViewDef.js';
import type { OneputEvent } from '@oneput/oneput/shared/declarative/oneputEvents.js';
import { Effect, Result, type ManagedRuntime } from 'effect';
import { assign, setup } from 'xstate';
import { fromEffect } from '@oneput/effect';
import { viewLayouts } from '../../../common/layout.js';
import type { ModelsContent, ModelsContext } from './content.js';
import {
  listModels,
  type ModelError,
  type ModelInfo,
  type ModelService
} from '../../../service/ModelService.js';

export type ViewEvent = { type: 'RETRY' } | { type: 'PICK_MODEL'; model: ModelInfo };
type ModelsView = ViewFor<ModelsContent, typeof viewLayouts, ViewEvent>;
type LoadResult = Result.Result<readonly ModelInfo[], ModelError>;

/** XState setup for the Model picker machine: actors, guards, and actions. */
export function createActions(runtime: ManagedRuntime.ManagedRuntime<ModelService, never>) {
  return setup({
    types: {
      input: {} as { provider: string },
      context: {} as ModelsContext,
      events: {} as OneputEvent | ViewEvent,
      meta: {} as { view?: ModelsView }
    },
    actors: {
      listModels: fromEffect(({ provider }: { provider: string }) =>
        runtime.contextEffect.pipe(
          Effect.flatMap((context) => listModels(provider).pipe(Effect.provideContext(context)))
        )
      )
    },
    guards: {
      modelsLoaded: (_, params: { result: LoadResult }) => Result.isSuccess(params.result),
      providerUnavailable: (_, params: { result: LoadResult }) =>
        Result.isFailure(params.result) && params.result.failure._tag === 'ProviderUnavailable',
      providerRejected: (_, params: { result: LoadResult }) =>
        Result.isFailure(params.result) && params.result.failure._tag === 'ProviderRejected'
    },
    actions: {
      storeResult: assign((_, params: { result: LoadResult }) =>
        Result.match(params.result, {
          onSuccess: (models) => ({ models, message: '' }),
          onFailure: (error) => ({ models: [], message: error.message })
        })
      )
    }
  });
}
