import type { ManagedRuntime } from 'effect';
import { declarativeAppWith } from '../../../common/declarative.js';
import { content } from './content.js';
import { createModelPickerMachine } from './machine.js';
import type { ModelService } from '../../../service/ModelService.js';

/**
 * The Model picker machine as a child of a routed app (`ROUTED_DECL`), see
 * {@link declarativeAppWith}. The host owns `runtime` and disposes it.
 */
export function createModelPickerApp({
  runtime
}: {
  runtime: ManagedRuntime.ManagedRuntime<ModelService, never>;
}) {
  return declarativeAppWith(createModelPickerMachine(runtime), content);
}
