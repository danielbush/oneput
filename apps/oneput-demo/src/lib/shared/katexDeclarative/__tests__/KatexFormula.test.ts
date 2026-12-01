// @vitest-environment jsdom
import { safeHtmlText } from '@oneput/safe-html';
import { describe, expect, test } from 'vitest';
import { DemoDocument } from '../../katex/katex.js';
import { KatexFormula } from '../KatexFormula.js';

function createFormula() {
  return new KatexFormula(DemoDocument.createNull());
}

/** The formula's preview as text, or null when there is none. */
function previewText(formula: KatexFormula) {
  const preview = formula.preview.get();
  return preview && safeHtmlText(preview);
}

describe('setSource', () => {
  test.each(['', '  '])('empty: "%s"', (source) => {
    // arrange
    const formula = createFormula();
    formula.setSource('x');

    // act
    formula.setSource(source);

    // assert
    expect(formula.source.get()).toBe(source);
    expect(formula.preview.get()).toBeNull();
    expect(formula.error.get()).toBeNull();
    expect(formula.canInsert.get()).toBe(false);
  });

  test('valid', () => {
    // arrange
    const formula = createFormula();

    // act
    formula.setSource('x');

    // assert
    expect(previewText(formula)).toContain('x');
    expect(formula.error.get()).toBeNull();
    expect(formula.canInsert.get()).toBe(true);
  });

  test('invalid twice, with no read between', () => {
    // arrange
    const formula = createFormula();
    formula.setSource('x');

    // act
    formula.setSource('x^');
    formula.setSource('x^{');

    // assert
    expect(previewText(formula)).toContain('x');
    expect(formula.error.get()).not.toBeNull();
    expect(formula.canInsert.get()).toBe(false);
  });

  test('invalid after empty', () => {
    // arrange
    const formula = createFormula();
    formula.setSource('x');
    formula.setSource('');

    // act
    formula.setSource('x^');

    // assert
    expect(formula.preview.get()).toBeNull();
    expect(formula.error.get()).not.toBeNull();
  });
});

describe('toggleDisplayMode', () => {
  test('valid', () => {
    // arrange
    const formula = createFormula();
    formula.setSource('x');
    const inline = formula.preview.get();

    // act
    formula.toggleDisplayMode();

    // assert
    expect(formula.displayMode.get()).toBe(true);
    expect(formula.preview.get()).not.toBe(inline);
    expect(formula.canInsert.get()).toBe(true);
  });

  test('invalid', () => {
    // arrange
    const formula = createFormula();
    formula.setSource('x');
    const valid = formula.preview.get();
    formula.setSource('x^');

    // act
    formula.toggleDisplayMode();

    // assert
    expect(formula.preview.get()).toBe(valid);
    expect(formula.canInsert.get()).toBe(false);
  });
});

test('reset, then invalid', () => {
  // arrange
  const formula = createFormula();
  formula.setSource('x');
  formula.toggleDisplayMode();

  // act
  formula.reset();
  const afterReset = [formula.source.get(), formula.displayMode.get(), formula.preview.get()];
  formula.setSource('x^');

  // assert
  expect(afterReset).toEqual(['', false, null]);
  expect(formula.preview.get()).toBeNull();
});
