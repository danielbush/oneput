# core

Taxonomy, DOM rules, and node walking. Lowest level; no operations here.
Use the helpers below before writing a raw DOM walk.

| File | Purpose | Key helpers |
|---|---|---|
| `taxonomy.ts` | Element classification predicates and CSS class constants | `isToken`, `isFocusable`, `isFocusCandidate`, `isNavigableFocusable`, `isOpaque`, `isInline`, `isInlineFlow`, `isImplicitLine`, `isLine`, `isLineSibling`, `isCursorTransparent`, `isFocusTransparent`, `isFocusTransparentNode`, `isIgnorable`, `isIgnorableNode`, `isDeletedToken`, `isDeletedSpace`, `isDeletedElement`, `isAnchor`, `isSpaceNode`, `isWhitespaceTextNode`, `isTokenizableTextNode`, `isRendered`, `JSED_*` class/attr constants |
| `sibling.ts` | Sibling traversal (`parentNode` siblings) | `getNextSibling(node, visit?, includeStart?)`, `getPreviousSibling(node, visit?, includeStart?)`, `getNextAuthoredSibling(node, includeStart?)` (skips ANCHOR, IGNORABLE and whitespace-only text), `getNextNodeSibling`, `getPreviousNodeSibling` (skip IGNORABLE), `getNextElementSibling`, `getPreviousElementSibling` (skip IGNORABLE), `getNextTokenSibling`, `getPreviousTokenSibling` |
| `walk2.ts` | Tree walk with explicit pre/post phases, no iterators (**preferred**) | `findNextNode(start, params)`, `findPreviousNode(start, params)`, `walkSubtree`; `Walk2Params` (`pre`, `post`, `shouldDescend`, `visitStart`, `visitCeiling`, `ceiling`) |
| `walk.ts` | Generator walk (**deprecated**, see `walk2.ts`; still used by `focus/Nav.ts`, `ops/focusable/find.ts`, `line.ts`) | `findNextNode`, `findPreviousNode` (generators), `getParent(start, ceiling)`, `shouldVisit` |
| `walk.md` | Walk ordering semantics (direction vs phase) | — (doc) |
| `line.ts` | LINE lookup and LINE_SIBLING traversal within a ceiling | `getLine(node)`, `isSameLine`, `getPreviousLineSibling(node, ceiling)`, `getNextLineSibling(node, ceiling)`, `getFirstLineSibling(line)`, `findNextEditableLine(from, ceiling)`, `findNextRenderedEditableLine(from, ceiling)`; `*V1` variants are reference-only |
| `lineSegment.ts` | LINE_SEGMENT query | `isLastText(node)` |
| `dom-rules.ts` | Public rules facade for editing decisions | `canCreateWithAnchor(tag)`, `canDelete(el, doc)`, `canWrapWith(tag)`, `getWrapCandidates()`, `getConversionCandidates(el)`; re-exports the insert/child helpers below |
| `dom-rules/html-content.ts` | HTML content-model tables | `LEAF`, `PHRASING_CONTENT`, `FLOW_CONTENT`, `isLeaf(tag)`, `getAllowableChildTags(tag)` |
| `dom-rules/insert-rules.ts` | Sibling insertion rules, incl. table section ordering | `getAllowableInsertBeforeTags/AfterTags(target)`, `getAllowableInsertBeforeOptions/AfterOptions(target)`, `getAllowableChildOptions(tag)` |
| `dom-rules/element-templates.ts` | Element spec + insert-option templates | `ElementSpec`, `ElementInsertOption`, `getElementInsertOptionsForTags(tags)` |

## Tests

`__tests__/`: `dom-rules`, `line`, `sibling`, `taxonomy`, `walk`, `walk2`.

## Pick a helper

- Next/previous sibling of any kind → `sibling.ts`
- Next/previous LINE_SIBLING → `line.ts`
- Generic subtree order → `walk2.ts`
- Is this element a TOKEN/FOCUSABLE/…? → `taxonomy.ts`
- May this tag go here? → `dom-rules.ts`
