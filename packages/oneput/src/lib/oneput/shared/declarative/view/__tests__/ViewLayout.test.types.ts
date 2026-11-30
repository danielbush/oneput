import { live, slot } from '../../Slot.js';
import { viewLayout } from '../../ViewLayout.js';
import { component } from './viewTypes.js';

viewLayout({
  // @ts-expect-error Only row params can be live.
  slots: { heading: live<string>() },
  create: component,
  params: () => ({})
});

viewLayout({
  // @ts-expect-error A slot name from Object.prototype would clash with the inherited member.
  slots: { toString: slot<string>() },
  create: component,
  params: () => ({})
});
viewLayout({
  // @ts-expect-error '__proto__' would set the prototype, not a slot.
  slots: { ['__proto__']: slot<string>() },
  create: component,
  params: () => ({})
});
