import { describe, test, expect } from 'vitest';
import { FocusIndicator } from '../indicators/FocusIndicator.js';
import { CSSFloatingTagIndicator } from '../indicators/CSSFloatingTagIndicator.js';
import { LegacyFloatingTagIndicator } from '../indicators/LegacyFloatingTagIndicator.js';
import { JSED_IMPLICIT_CLASS } from '../../../../lib/core/taxonomy.js';

const badge = () => document.querySelector<HTMLElement>('.jsed-tag-indicator');

describe('FocusIndicator', () => {
  test('defaults to legacy', () => {
    // act
    const indicator = FocusIndicator.createNull();

    // assert
    expect(indicator.mode).toBe('legacy');
    indicator.destroy();
  });

  test.each([
    ['element', '', 'P'],
    ['implicit line', JSED_IMPLICIT_CLASS, 'implicit line']
  ])('label: %s', (_, className, label) => {
    // arrange
    const indicator = FocusIndicator.createNull();
    const p = document.createElement('p');
    p.className = className;
    indicator.showIndicator(true);

    // act
    indicator.setTarget(p);

    // assert
    expect(badge()?.innerText).toBe(label);
    indicator.destroy();
  });

  test.each(['legacy', 'css'] as const)('renderer, %s: string, node, default', (mode) => {
    // arrange
    const css = new CSSFloatingTagIndicator({
      createElement: (tag) => document.createElement(tag),
      mount: (el) => document.body.appendChild(el)
    });
    const indicator = new FocusIndicator(LegacyFloatingTagIndicator.createNull(), css);
    indicator.setMode(mode);
    indicator.showIndicator(true);
    indicator.setTarget(document.createElement('p'));
    const icon = document.createElement('i');

    // act & assert
    indicator.setLabelRenderer((el, label) => `${el.tagName.toLowerCase()}:${label}`);
    expect(badge()?.innerText).toBe('p:P');
    indicator.setLabelRenderer(() => icon);
    expect(Array.from(badge()!.childNodes)).toEqual([icon]);
    indicator.setLabelRenderer(null);
    expect(badge()?.innerText).toBe('P');
    expect(icon.parentNode).toBeNull();
    indicator.destroy();
  });

  test('refresh re-runs the renderer', () => {
    // arrange
    const indicator = FocusIndicator.createNull();
    const p = document.createElement('p');
    indicator.showIndicator(true);
    indicator.setTarget(p);
    indicator.setLabelRenderer((el, label) => el.dataset.idable ?? label);
    p.dataset.idable = 'u1';

    // act
    indicator.refresh();

    // assert
    expect(badge()?.innerText).toBe('u1');
    indicator.destroy();
  });

  test.each(['legacy', 'css'] as const)('fragment, %s: re-show, mode switch', (mode) => {
    // arrange
    const css = new CSSFloatingTagIndicator({
      createElement: (tag) => document.createElement(tag),
      mount: (el) => document.body.appendChild(el)
    });
    const indicator = new FocusIndicator(LegacyFloatingTagIndicator.createNull(), css);
    const fragment = document.createDocumentFragment();
    fragment.append('named');
    indicator.setMode(mode);
    indicator.showIndicator(true);
    indicator.setTarget(document.createElement('p'));
    indicator.setLabelRenderer(() => fragment);

    // act
    indicator.showIndicator(false);
    indicator.showIndicator(true);
    indicator.setMode(mode === 'css' ? 'legacy' : 'css');
    indicator.setMode(mode);

    // assert
    const shown = Array.from(document.querySelectorAll<HTMLElement>('.jsed-tag-indicator')).filter(
      (el) => el.style.display !== 'none'
    );
    expect(shown.map((el) => el.textContent)).toEqual(['named']);
    indicator.destroy();
  });

  test.each(['legacy', 'css'] as const)('node in the document, %s: stays put', (mode) => {
    // arrange
    const css = new CSSFloatingTagIndicator({
      createElement: (tag) => document.createElement(tag),
      mount: (el) => document.body.appendChild(el)
    });
    const indicator = new FocusIndicator(LegacyFloatingTagIndicator.createNull(), css);
    const authored = document.body.appendChild(document.createElement('div'));
    const title = authored.appendChild(document.createElement('b'));
    title.textContent = 'title';
    indicator.setMode(mode);
    indicator.showIndicator(true);
    indicator.setTarget(authored);

    // act
    indicator.setLabelRenderer(() => title);

    // assert
    expect(title.parentNode).toBe(authored);
    expect(badge()?.textContent).toBe('title');
    indicator.destroy();
    authored.remove();
  });

  test.each([
    [
      'throws',
      () => {
        throw new Error('renderer');
      }
    ],
    ['not a node', () => undefined as unknown as Node]
  ])('failing renderer, %s: default label', (_, renderer) => {
    // arrange
    const indicator = FocusIndicator.createNull();
    indicator.setTarget(document.createElement('p'));
    indicator.setLabelRenderer(renderer);

    // act
    indicator.showIndicator(true);

    // assert
    expect(badge()?.innerText).toBe('P');
    indicator.destroy();
  });
});
