import { Context, Data, Deferred, Effect, Layer } from 'effect';

/** One model that a provider offers. */
export type ModelInfo = { readonly id: string; readonly name: string };

/** The provider did not answer. A retry can succeed. */
export class ProviderUnavailable extends Data.TaggedError('ProviderUnavailable')<{
  readonly provider: string;
  readonly message: string;
}> {}

/** The provider answered with a refusal, for example a bad key. A retry does not help. */
export class ProviderRejected extends Data.TaggedError('ProviderRejected')<{
  readonly provider: string;
  readonly message: string;
}> {}

export type ModelError = ProviderUnavailable | ProviderRejected;

/**
 * One configured answer of {@link ModelService.layerNull}. `pending` holds the
 * call until the test completes it. If the fiber is interrupted first, the
 * service completes `interrupted`.
 */
export type NullResponse =
  | readonly ModelInfo[]
  | ModelError
  | {
      readonly pending: Deferred.Deferred<readonly ModelInfo[], ModelError>;
      readonly interrupted: Deferred.Deferred<void>;
    };

function respond(response: NullResponse): Effect.Effect<readonly ModelInfo[], ModelError> {
  if (response instanceof ProviderUnavailable || response instanceof ProviderRejected) {
    return Effect.fail(response);
  }
  if ('pending' in response) {
    return Deferred.await(response.pending).pipe(
      Effect.onInterrupt(() => Deferred.succeed(response.interrupted, undefined))
    );
  }
  return Effect.succeed(response);
}

const anthropicModels: readonly ModelInfo[] = [
  { id: 'claude-opus-5-5', name: 'Claude Opus 5.5' },
  { id: 'claude-sonnet-5-5', name: 'Claude Sonnet 5.5' },
  { id: 'claude-haiku-5-5', name: 'Claude Haiku 5.5' }
];

/**
 * List the models of a provider. Each method returns an `Effect`, never a
 * `Promise`: the caller runs it and can interrupt it.
 */
export class ModelService extends Context.Service<
  ModelService,
  {
    readonly listModels: (
      provider: string
    ) => Effect.Effect<readonly ModelInfo[], ProviderUnavailable | ProviderRejected>;
  }
>()('oneput-demo/service/ModelService') {
  /**
   * A simulated provider API with a 1.5 s delay, so that you can press Back
   * while it loads. `anthropic` loads, `offline-provider` is unavailable, and
   * `bad-key-provider` and other providers are rejected.
   */
  static readonly layerLive = Layer.succeed(
    ModelService,
    ModelService.of({
      listModels: Effect.fn('ModelService.listModels')(function* (provider: string) {
        yield* Effect.sleep('1500 millis');
        switch (provider) {
          case 'anthropic':
            return anthropicModels;
          case 'offline-provider':
            return yield* new ProviderUnavailable({
              provider,
              message: `${provider} does not answer`
            });
          case 'bad-key-provider':
            return yield* new ProviderRejected({ provider, message: 'The API key is not valid' });
          default:
            return yield* new ProviderRejected({
              provider,
              message: `Unknown provider ${provider}`
            });
        }
      })
    })
  );

  /**
   * A service with no I/O. Each call for `provider` takes the next answer in
   * `responses[provider]`. A call with no answer left is a defect.
   */
  static layerNull(responses: Readonly<Record<string, readonly NullResponse[]>>) {
    return Layer.sync(ModelService, () => {
      const queues = new Map(Object.entries(responses).map(([key, list]) => [key, [...list]]));
      return ModelService.of({
        listModels: (provider) =>
          Effect.suspend(() => {
            const next = queues.get(provider)?.shift();
            return next === undefined
              ? Effect.die(new Error(`No null response left for provider "${provider}"`))
              : respond(next);
          })
      });
    });
  }
}

/** The domain Effect that UI actors call to list the models of `provider`. */
export const listModels = (provider: string) =>
  ModelService.use((service) => service.listModels(provider));
