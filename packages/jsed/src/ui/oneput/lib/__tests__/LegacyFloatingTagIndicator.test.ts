import { describe, it, test, expect, vi, afterEach } from 'vitest';
import { LegacyFloatingTagIndicator } from '../indicators/LegacyFloatingTagIndicator.js';

class NullObserver {
  observe() {}
  disconnect() {}
}

/**
 * Builds an indicator with a label already set, ready to be pointed at a
 * target. The label drives the measured size, so it must precede the target.
 */
function makeIndicator(label: string, opts: { offsetHeight?: number }): LegacyFloatingTagIndicator {
  const indicator = new LegacyFloatingTagIndicator(
    { getHeight: () => 768 },
    patchedCreateElement(opts),
    () => new NullObserver()
  );
  indicator.setLabel(label);
  return indicator;
}

/**
 * Creates a fake FOCUSABLE element with a configurable bounding rect.
 */
function fakeElement(
  tagName: string,
  rect: { top: number; bottom: number; left: number; right: number }
): HTMLElement {
  return {
    tagName,
    getBoundingClientRect: () => ({
      top: rect.top,
      bottom: rect.bottom,
      left: rect.left,
      right: rect.right,
      width: rect.right - rect.left,
      height: rect.bottom - rect.top,
      x: rect.left,
      y: rect.top,
      toJSON() {
        return this;
      }
    }),
    dataset: {},
    parentElement: null
  } as unknown as HTMLElement;
}

/**
 * Creates a createElement that monkey-patches offsetHeight
 * on the returned element (happy-dom returns 0 for layout measurements).
 */
function patchedCreateElement(opts?: { offsetHeight?: number }) {
  return (tagName: string) => {
    const el = document.createElement(tagName);
    Object.defineProperty(el, 'offsetHeight', { value: opts?.offsetHeight ?? 0 });
    return el;
  };
}

/**
 * Parses the indicator's `transform` style into anchor coordinates. The
 * indicator writes `translate(<x>px, <y>px) [translateY(-100%)]`.
 */
function parseTransform(transform: string | undefined): {
  x: number;
  y: number;
  above: boolean;
} {
  const match = transform?.match(
    /translate\(\s*(-?\d+(?:\.\d+)?)px\s*,\s*(-?\d+(?:\.\d+)?)px\s*\)/
  );
  if (!match) throw new Error(`expected translate(...) in transform, got: ${transform}`);
  if (transform!.includes('translateX')) {
    throw new Error(`unexpected translateX in LHS transform: ${transform}`);
  }
  return {
    x: Number(match[1]),
    y: Number(match[2]),
    above: transform!.includes('translateY(-100%)')
  };
}

describe('LegacyFloatingTagIndicator', () => {
  test('create() without IntersectionObserver', () => {
    // arrange
    const original = globalThis.IntersectionObserver;
    globalThis.IntersectionObserver = undefined as unknown as typeof IntersectionObserver;
    try {
      // act & assert
      expect(() => {
        const indicator = LegacyFloatingTagIndicator.create();
        // The observer is only built once there is a target.
        indicator.setTarget(document.createElement('div'));
        indicator.destroy();
      }).not.toThrow();
    } finally {
      globalThis.IntersectionObserver = original;
    }
  });

  test('same node, changed in place, is measured again', () => {
    // arrange
    const label = document.createElement('b');
    let height = 10;
    const indicator = new LegacyFloatingTagIndicator(
      { getHeight: () => 768 },
      (tagName) => {
        const el = document.createElement(tagName);
        Object.defineProperty(el, 'offsetHeight', { get: () => height });
        return el;
      },
      () => new NullObserver()
    );
    indicator.setLabel(label);
    indicator.setTarget(fakeElement('DIV', { top: 20, bottom: 100, left: 5, right: 20 }));
    indicator.showIndicator(true);
    height = 40;

    // act
    indicator.setLabel(label);

    // assert
    expect(parseTransform(indicator.element?.style.transform).above).toBe(false);
    indicator.destroy();
  });

  describe('positioning', () => {
    it('sits flush above the top-left of a small element with space above', () => {
      // arrange
      const target = fakeElement('DIV', { top: 200, bottom: 300, left: 50, right: 400 });
      const indicator = makeIndicator(target.tagName, { offsetHeight: 20 });

      // act
      indicator.setTarget(target);
      indicator.showIndicator(true);

      // assert
      const t = parseTransform(indicator.element?.style?.transform);
      expect(t).toEqual({ x: 50, y: 200, above: true });
    });

    it('sits above when the space above is exactly its height', () => {
      // arrange
      const target = fakeElement('DIV', { top: 20, bottom: 100, left: 50, right: 400 });
      const indicator = makeIndicator(target.tagName, { offsetHeight: 20 });

      // act
      indicator.setTarget(target);
      indicator.showIndicator(true);

      // assert
      const t = parseTransform(indicator.element?.style?.transform);
      expect(t).toEqual({ x: 50, y: 20, above: true });
    });

    it('drops flush below the element when there is no space above', () => {
      // arrange
      const target = fakeElement('P', { top: 10, bottom: 60, left: 50, right: 400 });
      const indicator = makeIndicator(target.tagName, { offsetHeight: 20 });

      // act
      indicator.setTarget(target);
      indicator.showIndicator(true);

      // assert
      const t = parseTransform(indicator.element?.style?.transform);
      expect(t).toEqual({ x: 50, y: 60, above: false });
    });

    it('anchors inside the top-left corner of a tall element with top visible', () => {
      // arrange
      const target = fakeElement('SECTION', { top: 100, bottom: 2000, left: 50, right: 800 });
      const indicator = makeIndicator(target.tagName, { offsetHeight: 20 });

      // act
      indicator.setTarget(target);
      indicator.showIndicator(true);

      // assert
      const t = parseTransform(indicator.element?.style?.transform);
      expect(t).toEqual({ x: 50, y: 100, above: false });
    });

    it('pins to the viewport top when the element top has scrolled past', () => {
      // arrange
      const target = fakeElement('DIV', { top: -200, bottom: 1500, left: 50, right: 800 });
      const indicator = makeIndicator(target.tagName, { offsetHeight: 20 });

      // act
      indicator.setTarget(target);
      indicator.showIndicator(true);

      // assert
      const t = parseTransform(indicator.element?.style?.transform);
      expect(t).toEqual({ x: 50, y: 0, above: false });
    });

    it('stays on screen when the element starts left of the viewport', () => {
      // arrange
      const target = fakeElement('DIV', { top: 200, bottom: 300, left: -30, right: 400 });
      const indicator = makeIndicator(target.tagName, { offsetHeight: 20 });

      // act
      indicator.setTarget(target);
      indicator.showIndicator(true);

      // assert
      const t = parseTransform(indicator.element?.style?.transform);
      expect(t).toEqual({ x: 0, y: 200, above: true });
    });
  });

  describe('scrolling', () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    test('hides, then re-shows once idle', () => {
      // arrange
      vi.useFakeTimers();
      const indicator = makeIndicator('DIV', {});
      indicator.setTarget(fakeElement('DIV', { top: 200, bottom: 300, left: 50, right: 400 }));
      indicator.showIndicator(true);

      // act & assert
      document.dispatchEvent(new Event('scroll'));
      expect(indicator.element?.style.display).toBe('none');
      vi.advanceTimersByTime(60);
      document.dispatchEvent(new Event('scroll'));
      vi.advanceTimersByTime(60);
      expect(indicator.element?.style.display).toBe('none');
      vi.advanceTimersByTime(40);
      expect(indicator.element?.style.display).toBe('');

      indicator.destroy();
    });

    test('resize hides, then re-positions once idle', () => {
      // arrange
      vi.useFakeTimers();
      const rect = { top: 200, bottom: 300, left: 50, right: 400 };
      const target = fakeElement('DIV', rect);
      target.getBoundingClientRect = () => ({ ...rect }) as DOMRect;
      const indicator = makeIndicator('DIV', {});
      indicator.setTarget(target);
      indicator.showIndicator(true);

      // act & assert
      rect.left = 80;
      window.dispatchEvent(new Event('resize'));
      expect(indicator.element?.style.display).toBe('none');
      vi.advanceTimersByTime(100);
      expect(indicator.element?.style.display).toBe('');
      expect(parseTransform(indicator.element?.style.transform).x).toBe(80);

      indicator.destroy();
    });

    test('re-entering the viewport mid-scroll waits for idle', () => {
      // arrange
      vi.useFakeTimers();
      let intersect = (_isIntersecting: boolean) => {};
      const indicator = new LegacyFloatingTagIndicator(
        { getHeight: () => 768 },
        patchedCreateElement(),
        (callback) => {
          intersect = (isIntersecting) =>
            callback([{ isIntersecting } as IntersectionObserverEntry], {} as IntersectionObserver);
          return new NullObserver();
        }
      );
      indicator.setTarget(fakeElement('DIV', { top: 200, bottom: 300, left: 50, right: 400 }));
      indicator.showIndicator(true);
      document.dispatchEvent(new Event('scroll'));
      intersect(false);

      // act & assert
      intersect(true);
      expect(indicator.element).toBeNull();
      vi.advanceTimersByTime(100);
      expect(indicator.element).not.toBeNull();

      indicator.destroy();
    });

    test('new target mid-scroll waits for idle', () => {
      // arrange
      vi.useFakeTimers();
      const indicator = makeIndicator('DIV', {});
      indicator.setTarget(fakeElement('DIV', { top: 200, bottom: 300, left: 50, right: 400 }));
      indicator.showIndicator(true);
      document.dispatchEvent(new Event('scroll'));

      // act & assert
      indicator.setTarget(fakeElement('DIV', { top: 200, bottom: 300, left: 90, right: 600 }));
      expect(indicator.element?.style.display).toBe('none');
      vi.advanceTimersByTime(100);
      expect(indicator.element?.style.display).toBe('');
      expect(parseTransform(indicator.element?.style.transform).x).toBe(90);

      indicator.destroy();
    });

    test('nested scroller', () => {
      // arrange
      const scroller = document.body.appendChild(document.createElement('div'));
      const indicator = makeIndicator('DIV', {});
      indicator.setTarget(fakeElement('DIV', { top: 200, bottom: 300, left: 50, right: 400 }));
      indicator.showIndicator(true);

      // act
      scroller.dispatchEvent(new Event('scroll'));

      // assert
      expect(indicator.element?.style.display).toBe('none');
      indicator.destroy();
      scroller.remove();
    });

    test.each([
      ['destroy', (i: LegacyFloatingTagIndicator) => i.destroy()],
      ['hide', (i: LegacyFloatingTagIndicator) => i.showIndicator(false)],
      ['detach', (i: LegacyFloatingTagIndicator) => i.setTarget(null)]
    ])('%s clears the timer', (_, stop) => {
      // arrange
      vi.useFakeTimers();
      const indicator = makeIndicator('DIV', {});
      indicator.setTarget(fakeElement('DIV', { top: 200, bottom: 300, left: 50, right: 400 }));
      indicator.showIndicator(true);
      document.dispatchEvent(new Event('scroll'));

      // Earlier indicators still listen for scroll, so count the difference.
      const pending = vi.getTimerCount();

      // act
      stop(indicator);

      // assert
      expect(vi.getTimerCount()).toBe(pending - 1);
      indicator.destroy();
    });
  });
});
