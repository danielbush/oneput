import type { Result } from 'neverthrow';
import type { ViewEvent } from '../model/ViewEvent.js';
import type { ReadError } from '../view/attempt.js';
import type { ResolvedValues, ViewError } from '../view/ResolvedView.js';
import type { CurrentView, Gates, RefreshPlan } from './RefreshPlan.js';

function layoutInputs({ view, gates }: CurrentView<ViewEvent>) {
  return [...view.layout.inputs, gates.canSend, gates.canGoBack];
}

/**
 * Plan an update of the layout params, placeholder and input text, for the
 * same snapshot. It writes only what changed, so an unrelated update keeps the
 * user's draft. A broken `live` source does not stop the update, but a broken
 * value source does.
 */
export function planValues<Event extends ViewEvent>(
  current: CurrentView<Event>,
  {
    live,
    values
  }: {
    live: Result<void, ReadError>;
    values: Result<{ values: ResolvedValues; gates: Gates }, ViewError>;
  }
): RefreshPlan<Event> {
  const notify: ViewError[] = live.isErr() ? [live.error] : [];
  if (values.isErr()) return { notify: [...notify, values.error], nextShown: {} };

  const { gates } = values.value;
  const view = { ...current.view, ...values.value.values };
  const next = { ...current, view, gates };
  const inputs = layoutInputs(current);
  const { placeholder, inputValue } = view;
  return {
    notify,
    layout: layoutInputs(next).some((input, index) => !Object.is(input, inputs[index]))
      ? { params: view.layout.params, inputSend: view.inputSend }
      : undefined,
    placeholder: placeholder === current.view.placeholder ? undefined : { to: placeholder },
    inputValue: inputValue === current.view.inputValue ? undefined : inputValue,
    nextShown: { current: next }
  };
}
