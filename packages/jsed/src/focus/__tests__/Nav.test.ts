import { describe, it, test, expect } from 'vitest';
import {
  byId,
  div,
  em,
  frag,
  inlineStyleHack,
  li,
  makeRoot,
  p,
  script,
  sel,
  t,
  ul
} from '../../test/util.js';
import { Nav, type OnRequestFocus } from '../Nav.js';
import type { JsedFocusRequestEvent } from '../../types.js';
import { JSED_FOCUS_CLASS, JSED_FOCUS_SIBLING } from '../../lib/core/taxonomy.js';

function trackFocusRequests(allow: boolean | ((evt: JsedFocusRequestEvent) => boolean) = true): {
  onFocusRequest: OnRequestFocus;
  data: JsedFocusRequestEvent[];
} {
  const data: JsedFocusRequestEvent[] = [];
  return {
    onFocusRequest: (evt) => {
      data.push(evt);
      return typeof allow === 'function' ? allow(evt) : allow;
    },
    data
  };
}

function expectFocusedElement(doc: ReturnType<typeof makeRoot>, el: HTMLElement) {
  const focused = Array.from(doc.root.querySelectorAll(`.${JSED_FOCUS_CLASS}`));
  expect(focused).toHaveLength(1);
  expect(focused[0]).toBe(el);
  expect(el.classList.contains(JSED_FOCUS_CLASS)).toBe(true);
}

function expectRootFocused(doc: ReturnType<typeof makeRoot>) {
  expect(doc.root.classList.contains(JSED_FOCUS_CLASS)).toBe(true);
  expect(doc.root.querySelectorAll(`.${JSED_FOCUS_CLASS}`)).toHaveLength(0);
}

function expectSiblingHighlights(doc: ReturnType<typeof makeRoot>, ids: string[]) {
  const highlighted = Array.from(doc.root.querySelectorAll(`.${JSED_FOCUS_SIBLING}`)).map(
    (el) => (el as HTMLElement).id
  );
  expect(highlighted).toEqual(ids);
}

function addRootSiblings(doc: ReturnType<typeof makeRoot>) {
  const before = doc.document.createElement('p');
  before.id = 'outside-before';
  before.textContent = 'before';
  const after = doc.document.createElement('p');
  after.id = 'outside-after';
  after.textContent = 'after';
  doc.root.before(before);
  doc.root.after(after);
  return { before, after };
}

describe('getAncestors', () => {
  test('empty when no FOCUS', () => {
    // arrange
    const doc = makeRoot(p({ id: 'p1' }, 'p1'));
    const nav = new Nav(doc);

    // act
    const ancestors = nav.getAncestors();

    // assert
    expect(ancestors).toEqual([]);
  });

  test('FOCUS-first through root', () => {
    // arrange
    const doc = makeRoot(ul({ id: 'list' }, li({ id: 'item' }, p({ id: 'p1' }, 'p1'))));
    const nav = new Nav(doc);
    nav.FOCUS(byId(doc, 'p1'));

    // act
    const ancestors = nav.getAncestors();

    // assert
    expect(ancestors.map((el) => el.id || el.tagName.toLowerCase())).toEqual([
      'p1',
      'item',
      'list',
      'root'
    ]);
    expect(ancestors[ancestors.length - 1]).toBe(doc.root);
  });

  test('includes FOCUS_TRANSPARENT ancestors', () => {
    // arrange
    const doc = makeRoot(
      div(
        { id: 'outer', 'data-jsed-focus': 'off' },
        p({ id: 'inner', 'data-jsed-focus': 'on' }, 'text')
      )
    );
    const nav = new Nav(doc);
    nav.FOCUS(byId(doc, 'inner'));

    // act
    const ancestors = nav.getAncestors();

    // assert
    expect(ancestors.map((el) => el.id || el.tagName.toLowerCase())).toEqual([
      'inner',
      'outer',
      'root'
    ]);
  });
});

describe('getChain', () => {
  test('empty when no FOCUS', () => {
    // arrange
    const doc = makeRoot(p({ id: 'p1' }, 'p1'));
    const nav = new Nav(doc);

    // act
    const chain = nav.getChain();

    // assert
    expect(chain).toEqual([]);
  });

  test('matches getAncestors when FOCUS is CURRENT_MARK', () => {
    // arrange
    const doc = makeRoot(ul({ id: 'list' }, li({ id: 'item' }, p({ id: 'p1' }, 'p1'))));
    const nav = new Nav(doc);
    nav.FOCUS(byId(doc, 'p1'));

    // act
    const chain = nav.getChain();

    // assert
    expect(chain).toEqual(nav.getAncestors());
  });

  test('keeps CURRENT_MARK tip after UP_CHAIN', () => {
    // arrange
    const doc = makeRoot(div({ id: 'section' }, p({ id: 'target' }, 'foo')));
    const nav = new Nav(doc);
    nav.FOCUS(byId(doc, 'target'));
    nav.UP_CHAIN();

    // act
    const chain = nav.getChain();

    // assert
    expect(nav.getFocus()?.id).toBe('section');
    expect(chain.map((el) => el.id || el.tagName.toLowerCase())).toEqual([
      'target',
      'section',
      'root'
    ]);
  });
});

describe('FOCUS', () => {
  it('should focus an FOCUSABLE (SIB_HIGHLIGHT)', () => {
    // arrange
    const doc = makeRoot(p({ id: 'p1' }, 'p1'));
    const nav = new Nav(doc);
    const p1 = doc.document.getElementById('p1') as HTMLElement;

    // act
    nav.REQUEST_FOCUS(p1);

    // assert
    expectFocusedElement(doc, p1);
    expectSiblingHighlights(doc, []);
  });

  it('should not focus a non-FOCUSABLE', () => {
    // arrange
    const doc = makeRoot(frag(script({ id: 'p1' }, 'p1')));
    const nav = new Nav(doc);
    nav.FOCUS(doc.root);
    const p1 = doc.document.getElementById('p1') as HTMLElement;

    // act
    nav.REQUEST_FOCUS(p1);

    // assert
    expect(nav.getFocus()).toBe(doc.root);
  });

  it('should not focus a FOCUS_TRANSPARENT element', () => {
    // arrange
    const doc = makeRoot(
      div({ id: 'outer', 'data-jsed-focus': 'off' }, p({ id: 'inner' }, 'text'))
    );
    const nav = new Nav(doc);
    nav.FOCUS(doc.root);

    // act
    nav.REQUEST_FOCUS(byId(doc, 'outer'));

    // assert
    expect(nav.getFocus()).toBe(doc.root);
  });

  it('should focus a descendant that opts in under a FOCUS_TRANSPARENT element', () => {
    // arrange
    const doc = makeRoot(
      div(
        { id: 'outer', 'data-jsed-focus': 'off' },
        p({ id: 'skipped' }, 'skipped'),
        p({ id: 'inner', 'data-jsed-focus': 'on' }, 'inner')
      )
    );
    const nav = new Nav(doc);
    nav.FOCUS(doc.root);

    // act
    nav.REQUEST_FOCUS(byId(doc, 'inner'));

    // assert
    expectFocusedElement(doc, byId(doc, 'inner'));
  });

  it('scrolls a hidden FOCUSABLE back into view with nearest alignment', () => {
    // arrange
    const doc = makeRoot(p({ id: 'p1' }, 'p1'), {
      viewportScrollerOpts: {
        getElementRect: (el) =>
          el.id === 'p1'
            ? {
                top: -10,
                left: 0,
                bottom: 10,
                right: 10,
                width: 10,
                height: 20
              }
            : undefined
      }
    });
    const nav = new Nav(doc);
    const p1 = byId(doc, 'p1');
    const scrollRequests = doc.viewportScroller.trackScrollRequests();
    scrollRequests.data.length = 0;

    // act
    nav.REQUEST_FOCUS(p1);

    // assert
    expect(scrollRequests.data).toEqual([
      {
        element: p1,
        options: {
          block: 'nearest',
          inline: 'nearest',
          behavior: 'smooth'
        }
      }
    ]);
  });

  it('scrolls a FOCUSABLE into view when it is clipped by a nested scroll container', () => {
    // arrange
    const doc = makeRoot(
      div(
        {
          id: 'scrollport'
        },
        p({ id: 'p1' }, 'p1')
      ),
      {
        viewportScrollerOpts: {
          getElementRect: (el) =>
            el.id === 'p1'
              ? {
                  top: 160,
                  left: 0,
                  bottom: 190,
                  right: 100,
                  width: 100,
                  height: 30
                }
              : undefined,
          getScrollportRects: (el) =>
            el.id === 'p1'
              ? [
                  {
                    top: 0,
                    left: 0,
                    bottom: 150,
                    right: 300,
                    width: 300,
                    height: 150
                  }
                ]
              : undefined
        }
      }
    );
    const nav = new Nav(doc);
    const p1 = byId(doc, 'p1');
    const scrollRequests = doc.viewportScroller.trackScrollRequests();
    scrollRequests.data.length = 0;

    // act
    nav.REQUEST_FOCUS(p1);

    // assert
    expect(scrollRequests.data).toEqual([
      {
        element: p1,
        options: {
          block: 'nearest',
          inline: 'nearest',
          behavior: 'smooth'
        }
      }
    ]);
  });
});

describe('SIB_HIGHLIGHT', () => {
  it('should highlight current siblings of the active element', () => {
    // arrange
    const doc = makeRoot(frag(p('p1'), p({ id: 'p2' }, 'p2'), p('p3'), p('p4')));
    const nav = new Nav(doc);
    nav.FOCUS(doc.root);
    byId(doc, 'p2').focus();

    // act
    nav.SIB_HIGHLIGHT();

    // assert
    expectRootFocused(doc);
    expectSiblingHighlights(doc, []);
  });
});

test('REC_NEXT should recurse down', () => {
  // arrange
  const doc = makeRoot(
    div(
      { id: 'div1' }, //
      div(
        { id: 'div1-1' }, //
        p({ id: 'p1' }, 'text-1'),
        p({ id: 'p2' }, 'text-2')
      )
    )
  );
  const nav = new Nav(doc);
  nav.FOCUS(doc.root);

  // act
  nav.REC_NEXT();
  expectFocusedElement(doc, byId(doc, 'div1'));
  expectSiblingHighlights(doc, []);

  nav.REC_NEXT();
  expectFocusedElement(doc, byId(doc, 'div1-1'));
  expectSiblingHighlights(doc, []);

  nav.REC_NEXT();
  expectFocusedElement(doc, byId(doc, 'p1'));
  expectSiblingHighlights(doc, ['p2']);

  nav.REC_NEXT();
  expectFocusedElement(doc, byId(doc, 'p2'));
  expectSiblingHighlights(doc, ['p1']);

  nav.REC_NEXT();
  expectFocusedElement(doc, byId(doc, 'p2'));
  expectSiblingHighlights(doc, ['p1']);
});

test('REC_NEXT should descend through FOCUS_TRANSPARENT elements', () => {
  // arrange
  const doc = makeRoot(
    frag(
      p({ id: 'before' }, 'before'),
      div(
        { id: 'outer', 'data-jsed-focus': 'off' },
        p({ id: 'skipped' }, 'skipped'),
        p({ id: 'inner', 'data-jsed-focus': 'on' }, 'inner')
      )
    )
  );
  const nav = new Nav(doc);
  nav.FOCUS(byId(doc, 'before'));

  // act
  nav.REC_NEXT();

  // assert
  expectFocusedElement(doc, byId(doc, 'inner'));
  expectSiblingHighlights(doc, []);
});

test('DOWN_CHAIN should descend through FOCUS_TRANSPARENT elements', () => {
  // arrange
  const doc = makeRoot(
    div(
      { id: 'outer', 'data-jsed-focus': 'off' },
      p({ id: 'skipped' }, 'skipped'),
      p({ id: 'inner', 'data-jsed-focus': 'on' }, 'inner')
    )
  );
  const nav = new Nav(doc);
  nav.FOCUS(doc.root);

  // act
  nav.DOWN_CHAIN();

  // assert
  expectFocusedElement(doc, byId(doc, 'inner'));
  expectSiblingHighlights(doc, []);
});

test('REC_PREV should recurse up', () => {
  // arrange
  const doc = makeRoot(
    div(
      { id: 'div1' }, //
      div(
        { id: 'div1-1' }, //
        p({ id: 'p1' }, 'text-1')
      )
    )
  );
  const nav = new Nav(doc);
  nav.FOCUS(byId(doc, 'p1'));

  // act
  nav.REC_PREV();
  expectFocusedElement(doc, byId(doc, 'div1-1'));
  expectSiblingHighlights(doc, []);

  nav.REC_PREV();
  expectFocusedElement(doc, byId(doc, 'div1'));
  expectSiblingHighlights(doc, []);

  nav.REC_PREV();
  expectFocusedElement(doc, byId(doc, 'div1'));
  expectSiblingHighlights(doc, []);
});

test('SIB_NEXT should walk to next sibling', () => {
  // arrange
  const doc = makeRoot(
    ul(
      { id: 'ul' },
      li({ id: 'li1' }, 'item 1'),
      li({ id: 'li2' }, ul(li('trap'))),
      li({ id: 'li3' }, 'item 3')
    )
  );
  const nav = new Nav(doc);
  nav.FOCUS(byId(doc, 'li1'));

  // act
  nav.SIB_NEXT();
  expectFocusedElement(doc, byId(doc, 'li2'));
  expectSiblingHighlights(doc, ['li1', 'li3']);

  nav.SIB_NEXT();
  expectFocusedElement(doc, byId(doc, 'li3'));
  expectSiblingHighlights(doc, ['li2']);

  nav.SIB_NEXT(); // no wrap around
  expectFocusedElement(doc, byId(doc, 'li3'));
  expectSiblingHighlights(doc, ['li2']);
});

test('SIB_NEXT should descend through a FOCUS_TRANSPARENT_SIBLING', () => {
  // arrange
  const doc = makeRoot(
    frag(
      p({ id: 'before' }, 'before'),
      div(
        { id: 'outer', 'data-jsed-focus': 'off' },
        p({ id: 'skipped' }, 'skipped'),
        p({ id: 'inner', 'data-jsed-focus': 'on' }, 'inner')
      )
    )
  );
  const nav = new Nav(doc);
  nav.FOCUS(byId(doc, 'before'));

  // act
  nav.SIB_NEXT();

  // assert
  expectFocusedElement(doc, byId(doc, 'inner'));
});

test('SIB_NEXT stays inside the document root when root is focused', () => {
  // arrange
  const doc = makeRoot(p({ id: 'inside' }, 'inside'));
  const { after } = addRootSiblings(doc);
  const nav = new Nav(doc);
  nav.FOCUS(doc.root);

  // act
  nav.SIB_NEXT();

  // assert
  expectRootFocused(doc);
  expect(after.classList.contains(JSED_FOCUS_CLASS)).toBe(false);
  expect(after.classList.contains(JSED_FOCUS_SIBLING)).toBe(false);
});

test('SIB_PREV should walk to previous sibling', () => {
  // arrange
  const doc = makeRoot(
    ul(
      { id: 'ul' },
      li({ id: 'li1' }, 'item 1'),
      li({ id: 'li2' }, ul(li('trap'))),
      li({ id: 'li3' }, 'item 3')
    )
  );
  const nav = new Nav(doc);
  nav.FOCUS(byId(doc, 'li3'));

  // act
  nav.SIB_PREV();
  expectFocusedElement(doc, byId(doc, 'li2'));
  expectSiblingHighlights(doc, ['li1', 'li3']);

  nav.SIB_PREV();
  expectFocusedElement(doc, byId(doc, 'li1'));
  expectSiblingHighlights(doc, ['li2']);

  nav.SIB_PREV(); // no wrap around
  expectFocusedElement(doc, byId(doc, 'li1'));
  expectSiblingHighlights(doc, ['li2']);
});

test('SIB_PREV should descend through a FOCUS_TRANSPARENT_SIBLING', () => {
  // arrange
  const doc = makeRoot(
    frag(
      div(
        { id: 'outer', 'data-jsed-focus': 'off' },
        p({ id: 'inner', 'data-jsed-focus': 'on' }, 'inner'),
        p({ id: 'skipped' }, 'skipped')
      ),
      p({ id: 'after' }, 'after')
    )
  );
  const nav = new Nav(doc);
  nav.FOCUS(byId(doc, 'after'));

  // act
  nav.SIB_PREV();

  // assert
  expectFocusedElement(doc, byId(doc, 'inner'));
});

test('SIB_PREV stays inside the document root when root is focused', () => {
  // arrange
  const doc = makeRoot(p({ id: 'inside' }, 'inside'));
  const { before } = addRootSiblings(doc);
  const nav = new Nav(doc);
  nav.FOCUS(doc.root);

  // act
  nav.SIB_PREV();

  // assert
  expectRootFocused(doc);
  expect(before.classList.contains(JSED_FOCUS_CLASS)).toBe(false);
  expect(before.classList.contains(JSED_FOCUS_SIBLING)).toBe(false);
});

test('SIB_NEXT_OR_UP walks to the next sibling when one exists', () => {
  // arrange
  const doc = makeRoot(
    div(
      { id: 'outer' },
      div({ id: 'a' }, p({ id: 'a1' }, 'a1'), p({ id: 'a2' }, 'a2')),
      div({ id: 'b' }, p({ id: 'b1' }, 'b1'))
    )
  );
  const nav = new Nav(doc);
  nav.FOCUS(byId(doc, 'a1'));

  // act
  nav.SIB_NEXT_OR_UP();

  // assert
  expectFocusedElement(doc, byId(doc, 'a2'));
});

test('SIB_NEXT_OR_UP climbs to a FOCUS_TRANSPARENT_SIBLING descendant', () => {
  // arrange
  const doc = makeRoot(
    div(
      { id: 'root' },
      div({ id: 'before' }, p({ id: 'current' }, 'current')),
      div(
        { id: 'outer', 'data-jsed-focus': 'off' },
        p({ id: 'skipped' }, 'skipped'),
        p({ id: 'inner', 'data-jsed-focus': 'on' }, 'inner')
      )
    )
  );
  const nav = new Nav(doc);
  nav.FOCUS(byId(doc, 'current'));

  // act
  nav.SIB_NEXT_OR_UP();

  // assert
  expectFocusedElement(doc, byId(doc, 'inner'));
});

test('SIB_NEXT_OR_UP climbs to an ancestor sibling without focusing the parent', () => {
  // arrange
  const doc = makeRoot(
    div(
      { id: 'outer' },
      div({ id: 'a' }, p({ id: 'a1' }, 'a1'), p({ id: 'a2' }, 'a2')),
      div({ id: 'b' }, p({ id: 'b1' }, 'b1'))
    )
  );
  const nav = new Nav(doc);
  nav.FOCUS(byId(doc, 'a2'));

  // act — a2 has no next sibling, so climb past parent #a to its sibling #b
  nav.SIB_NEXT_OR_UP();

  // assert
  expectFocusedElement(doc, byId(doc, 'b'));
});

test('SIB_NEXT_OR_UP stays put when no ancestor has a following sibling', () => {
  // arrange
  const doc = makeRoot(div({ id: 'outer' }, div({ id: 'a' }, p({ id: 'a1' }, 'a1'))));
  const nav = new Nav(doc);
  nav.FOCUS(byId(doc, 'a1'));

  // act
  nav.SIB_NEXT_OR_UP();

  // assert
  expectFocusedElement(doc, byId(doc, 'a1'));
});

test('SIB_NEXT_OR_UP stays inside the document root when root is focused', () => {
  // arrange
  const doc = makeRoot(p({ id: 'inside' }, 'inside'));
  const { after } = addRootSiblings(doc);
  const nav = new Nav(doc);
  nav.FOCUS(doc.root);

  // act
  nav.SIB_NEXT_OR_UP();

  // assert
  expectRootFocused(doc);
  expect(after.classList.contains(JSED_FOCUS_CLASS)).toBe(false);
  expect(after.classList.contains(JSED_FOCUS_SIBLING)).toBe(false);
});

test('SIB_PREV_OR_UP walks to the previous sibling when one exists', () => {
  // arrange
  const doc = makeRoot(div({ id: 'a' }, p({ id: 'a1' }, 'a1'), p({ id: 'a2' }, 'a2')));
  const nav = new Nav(doc);
  nav.FOCUS(byId(doc, 'a2'));

  // act
  nav.SIB_PREV_OR_UP();

  // assert
  expectFocusedElement(doc, byId(doc, 'a1'));
});

test('SIB_PREV_OR_UP focuses the parent when previous siblings are exhausted', () => {
  // arrange
  const doc = makeRoot(div({ id: 'a' }, p({ id: 'a1' }, 'a1'), p({ id: 'a2' }, 'a2')));
  const nav = new Nav(doc);
  nav.FOCUS(byId(doc, 'a1'));

  // act — a1 has no previous sibling, so visit the parent #a
  nav.SIB_PREV_OR_UP();

  // assert
  expectFocusedElement(doc, byId(doc, 'a'));
});

test('SIB_PREV_OR_UP stays put at the top of the tree', () => {
  // arrange
  const doc = makeRoot(div({ id: 'outer' }, p({ id: 'a1' }, 'a1')));
  const nav = new Nav(doc);
  nav.FOCUS(byId(doc, 'outer'));

  // act — outer's only parent is the root ceiling
  nav.SIB_PREV_OR_UP();

  // assert
  expectFocusedElement(doc, byId(doc, 'outer'));
});

test('SIB_PREV_OR_UP stays inside the document root when root is focused', () => {
  // arrange
  const doc = makeRoot(p({ id: 'inside' }, 'inside'));
  const { before } = addRootSiblings(doc);
  const nav = new Nav(doc);
  nav.FOCUS(doc.root);

  // act
  nav.SIB_PREV_OR_UP();

  // assert
  expectRootFocused(doc);
  expect(before.classList.contains(JSED_FOCUS_CLASS)).toBe(false);
  expect(before.classList.contains(JSED_FOCUS_SIBLING)).toBe(false);
});

test('SIB_PREV_OR_UP tunnels into a FOCUS_TRANSPARENT previous sibling when climbing', () => {
  // arrange — title nested in a row wrapper; children slot is the row's sibling
  // (task-list shape). DOWN tunnels row→children→p2; UP must reverse to p1,
  // not skip the opaque-to-descent walk and land on #outer.
  const doc = makeRoot(
    ul(
      { id: 'outer' },
      li(
        { 'data-jsed-focus': 'off' },
        div({ id: 'row' }, p({ id: 'p1', 'data-jsed-focus': 'on' }, 'p1')),
        div(
          { id: 'children' },
          ul(li({ 'data-jsed-focus': 'off' }, div(p({ id: 'p2', 'data-jsed-focus': 'on' }, 'p2'))))
        )
      )
    )
  );
  const nav = new Nav(doc);
  nav.FOCUS(byId(doc, 'p1'));
  nav.SIB_NEXT_OR_UP();
  expectFocusedElement(doc, byId(doc, 'p2'));

  // act
  nav.SIB_PREV_OR_UP();

  // assert
  expectFocusedElement(doc, byId(doc, 'p1'));
});

test('SIB_PREV_OR_UP visits the containing FOCUSABLE before its previous sibling', () => {
  // arrange — first title under a transparent item; peer sits before the list
  const doc = makeRoot(
    frag(
      p({ id: 'before' }, 'before'),
      ul(
        { id: 'list' },
        li(
          { 'data-jsed-focus': 'off' },
          div({ id: 'row' }, p({ id: 'title', 'data-jsed-focus': 'on' }, 'title'))
        )
      )
    )
  );
  const nav = new Nav(doc);
  nav.FOCUS(byId(doc, 'title'));

  // act
  nav.SIB_PREV_OR_UP();

  // assert — parent list first; another UP would reach #before
  expectFocusedElement(doc, byId(doc, 'list'));
});

test('SIB_HIGHLIGHT does not mark document root siblings', () => {
  // arrange
  const doc = makeRoot(p({ id: 'inside' }, 'inside'));
  const { before, after } = addRootSiblings(doc);
  const nav = new Nav(doc);

  // act
  nav.FOCUS(doc.root);

  // assert
  expectRootFocused(doc);
  expect(before.classList.contains(JSED_FOCUS_SIBLING)).toBe(false);
  expect(after.classList.contains(JSED_FOCUS_SIBLING)).toBe(false);
  expect(doc.SIB_HIGHLIGHT.size).toBe(0);
});

test('UP can walk up successive parent elements', () => {
  // arrange
  const doc = makeRoot(div({ id: 'id1' }, div({ id: 'id2' }, div({ id: 'id3' }, 'id3'))));
  const nav = new Nav(doc);
  nav.FOCUS(byId(doc, 'id3'));

  // act
  nav.UP();
  expectFocusedElement(doc, byId(doc, 'id2'));
  expectSiblingHighlights(doc, []);

  nav.UP();
  expectFocusedElement(doc, byId(doc, 'id1'));
  expectSiblingHighlights(doc, []);

  nav.UP();
  expectRootFocused(doc);
  expectSiblingHighlights(doc, []);

  nav.UP(); // no wrap around
  expectRootFocused(doc);
  expectSiblingHighlights(doc, []);
});

test('UP_CHAIN skips FOCUS_TRANSPARENT ancestors', () => {
  // arrange
  const doc = makeRoot(
    div(
      { id: 'outer' },
      div(
        { id: 'transparent', 'data-jsed-focus': 'off' }, //
        p({ id: 'inner', 'data-jsed-focus': 'on' }, 'inner')
      )
    )
  );
  const nav = new Nav(doc);
  nav.FOCUS(byId(doc, 'inner'));

  // act
  nav.UP_CHAIN();

  // assert
  expectFocusedElement(doc, byId(doc, 'outer'));
});

describe('focus controller', () => {
  it('should call the focus controller when REQUEST_FOCUS targets a FOCUSABLE', () => {
    // arrange
    const doc = makeRoot(frag(p({ id: 'p1' }, 'p1'), p({ id: 'p2' }, 'p2')));
    const requests = trackFocusRequests();
    const nav = new Nav(doc, requests.onFocusRequest);
    requests.data.length = 0;

    // act
    nav.REQUEST_FOCUS(byId(doc, 'p1'));

    // assert
    expect(requests.data).toEqual([
      expect.objectContaining({
        type: 'FOCUS_REQUEST',
        targetType: 'FOCUSABLE',
        element: byId(doc, 'p1')
      })
    ]);
  });

  it('should pass same-element event when REQUEST_FOCUS targets the already-focused element', () => {
    // arrange
    const doc = makeRoot(frag(p({ id: 'p1' }, 'p1'), p({ id: 'p2' }, 'p2')));
    const requests = trackFocusRequests(false);
    const nav = new Nav(doc, requests.onFocusRequest);
    const p1 = byId(doc, 'p1');
    nav.FOCUS(p1);
    requests.data.length = 0;

    // act
    nav.REQUEST_FOCUS(p1);

    // assert
    expect(requests.data).toEqual([
      expect.objectContaining({
        type: 'FOCUS_REQUEST',
        targetType: 'FOCUSABLE',
        element: p1
      })
    ]);
  });

  it('should not change FOCUS when controller returns false', () => {
    // arrange
    const doc = makeRoot(frag(p({ id: 'p1' }, 'p1'), p({ id: 'p2' }, 'p2')));
    const nav = new Nav(doc, () => false);
    const p1 = byId(doc, 'p1');
    nav.FOCUS(p1);

    // act
    nav.REQUEST_FOCUS(byId(doc, 'p2'));

    // assert — focus should still be on p1
    expect(nav.getFocus()).toBe(p1);
  });

  it('should allow focus change when controller returns true', () => {
    // arrange
    const doc = makeRoot(frag(p({ id: 'p1' }, 'p1'), p({ id: 'p2' }, 'p2')));
    const nav = new Nav(doc, () => true);
    nav.FOCUS(byId(doc, 'p1'));

    // act
    nav.REQUEST_FOCUS(byId(doc, 'p2'));

    // assert
    expect(nav.getFocus()).toBe(byId(doc, 'p2'));
  });
});

describe('OPAQUE', () => {
  test.todo('KATEX_OPAQUE - should ignore katex opaques', () => {
    // arrange
    const doc = makeRoot(
      div(
        { id: 'div1' },
        div({ class: 'katex' }, div('should not go here')),
        div({ id: 'div2' }, 'div')
      )
    );
    const nav = new Nav(doc);

    // act
    nav.REC_NEXT();
    nav.REC_NEXT();

    // assert
    // expect(doc.active).toEqual(doc.document.getElementById('div2'));
  });
});

describe('SELECTION_WRAPPER', () => {
  test('REQUEST_FOCUS focuses its parent', () => {
    // arrange
    const doc = makeRoot(p({ id: 'p1' }, sel(t('a'))));
    const requests = trackFocusRequests();
    const nav = new Nav(doc, requests.onFocusRequest);
    const wrapper = byId(doc, 'p1').firstElementChild;

    // act
    nav.REQUEST_FOCUS(wrapper);

    // assert
    expectFocusedElement(doc, byId(doc, 'p1'));
    expect(requests.data).toEqual([
      { type: 'FOCUS_REQUEST', targetType: 'FOCUSABLE', element: byId(doc, 'p1') }
    ]);
  });

  test('SIB_NEXT skips it', () => {
    // arrange
    const doc = makeRoot(
      p(
        em({ id: 'e1', ...inlineStyleHack }, 'a'),
        sel(t('b')),
        em({ id: 'e2', ...inlineStyleHack }, 'c')
      )
    );
    const nav = new Nav(doc);
    nav.FOCUS(byId(doc, 'e1'));

    // act
    nav.SIB_NEXT();

    // assert
    expectFocusedElement(doc, byId(doc, 'e2'));
  });
});
