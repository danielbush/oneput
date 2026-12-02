import type { ManagedRuntime } from 'effect';
import { declarativeAppWith } from '../../../common/declarative.js';
import { content } from './content.js';
import { createMachine } from './machine.js';
import type { ModelService } from '../../../service/ModelService.js';

/**
 * The Model picker machine as a child of a routed app (`ROUTED_DECL`), see
 * {@link declarativeAppWith}. The host owns `runtime` and disposes it.
 */
export function createApp({
  runtime
}: {
  runtime: ManagedRuntime.ManagedRuntime<ModelService, never>;
}) {
  return declarativeAppWith(createMachine(runtime), content);
}
