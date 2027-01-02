import { test, expect } from 'vitest';
import { CSSFloatingTagIndicator } from '../indicators/CSSFloatingTagIndicator.js';

test('node moved elsewhere stays there', () => {
  // arrange
  const mounted: HTMLElement[] = [];
  const indicator = new CSSFloatingTagIndicator({
    createElement: (tag) => document.createElement(tag),
    mount: (el) => mounted.push(el)
  });
  const label = document.createElement('b');
  indicator.setTarget(document.createElement('p'));
  indicator.showIndicator(true);
  indicator.setLabel(label);
  const elsewhere = document.createElement('div');
  elsewhere.append(label);

  // act
  indicator.setLabel(label);

  // assert
  expect(label.parentNode).toBe(elsewhere);
  expect(mounted[0]?.innerHTML).toBe('<b></b>');
  indicator.destroy();
});
