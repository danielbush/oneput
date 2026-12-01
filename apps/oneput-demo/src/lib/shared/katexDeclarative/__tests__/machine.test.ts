// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createActor } from 'xstate';
import { DemoDocument } from '../../katex/katex.js';
import { KatexFormula } from '../KatexFormula.js';
import { createKatexMachine } from '../machine.js';

function setUp() {
  const doc = DemoDocument.createNull();
  const formula = new KatexFormula(doc);
  return { formula, machine: createKatexMachine(doc, formula) };
}

describe('KaTeX machine', () => {
  it('keeps the same snapshot when the user types and toggles display mode', () => {
    // arrange
    const { formula, machine } = setUp();
    const actor = createActor(machine).start();
    const before = actor.getSnapshot();

    // act
    actor.send({ type: 'INPUT_CHANGED', value: 'x' });
    actor.send({ type: 'TOGGLE_DISPLAY_MODE' });

    // assert
    expect(actor.getSnapshot()).toBe(before);
    expect(actor.getSnapshot().can({ type: 'INSERT' })).toBe(true);
    expect([formula.source.get(), formula.displayMode.get()]).toEqual(['x', true]);
  });

  it('starts with an empty inline formula each time', () => {
    // arrange
    const { formula, machine } = setUp();
    const first = createActor(machine).start();
    first.send({ type: 'INPUT_CHANGED', value: 'x' });
    first.send({ type: 'TOGGLE_DISPLAY_MODE' });
    first.send({ type: 'BACK' });

    // act
    createActor(machine).start();

    // assert
    expect(first.getSnapshot().status).toBe('done');
    expect([formula.source.get(), formula.displayMode.get()]).toEqual(['', false]);
  });
});
