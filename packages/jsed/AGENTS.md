# Jsed

Jsed is an HTML editor that lets you edit HTML content using Oneput as the interface. Use the `/jsed` skill to get oriented quickly.

## Changes

This codebase is new. Avoid preserving old apis or features, do not keep legacy code. Always prefer replacing with better implementations and apis. It's paramount that we get the foundations right so that future changes can be added easily and in a modular fashion.

## Document content

`JsedDocument.create(root, html)` checks HTML before insertion. The root-only
factory checks caller-built nodes before editor setup. Paste, patch, create,
convert and export use the shared document policy in `@oneput/safe-html`.
See `docs/architecture.md` and `THREAT_MODEL.md` for boundaries and accepted risks.

## Demo app

`apps/jsed-demo` shows jsed. It is not meant to be consumed. Track its issues here, in this package: security findings in `THREAT_MODEL.md`, and other issues in this package's docs and backlog. Do not create separate docs for the demo.

## Tests

- use `makeRoot` to create documents
- for lower-level tests, `buildParent` can be simpler and more convenient
- use `identify` and `identifyChildren` to assert the state of the DOM
- use `findTokenByText` when finding tokens

## Deep modules structure

Top level modules

- src/lib/editor/Editor.ts
- src/lib/editor/EditorController.ts
- src/lib/cursor/Cursor.ts
- src/oneput/JsedEditDocumentUI.ts
- src/ui/actions.ts
- src/ui/menuItems.ts

Some subsystems have reports or particular instructions:

- [editor AGENTS.md](./src/editor/AGENTS.md)
- [cursor AGENTS.md](./src/cursor/AGENTS.md)

Everything else is either intermediate or lower level operations.

The lowest levels

- [src/lib/core](./src/lib/core/README.md) — taxonomy, DOM rules, node walking, siblings
- src/lib/ops — one module per kind of operation on a document
  - src/lib/ops/focusable — element-level ops (create, insert, move, remove, split, paste, convert, unwrap) plus FOCUSABLE lookup in `find.ts`
  - src/lib/ops/token.ts, space.ts, anchor.ts — the TOKEN/text layer
  - src/lib/ops/attributes.ts — strip or move DOM attributes, e.g. UNIQUE_ATTRIBUTES when elements are copied or split

Before writing an ad-hoc helper inside a higher-level op (for example, a raw DOM walk loop using `nextSibling`/`previousSibling`/`childNodes`), check `src/lib/core/README.md` and `src/lib/ops/`. Reuse an existing primitive, or promote a genuinely reusable one into `lib/core` or `lib/ops` instead of duplicating it locally.

The top-level modules are the tip of the iceberg — they have simple interfaces and tell you _what_ the system does. A human or agent should be able to understand the whole system by reading the architecture narrative and browsing the top-level source files, without descending unless they need to change how something works internally.

## Shared vocabulary

Humans express intent in high-level natural language; agents translate that into concrete implementation. A shared vocabulary of precise terms bridges the two — the human can say "SPLIT_BY_TOKEN after the focused TOKEN" and the agent knows exactly what that means at the code level. Over time this vocabulary grows as new concepts emerge.

Terms are written in UPPER_SNAKE_CASE to stand out in conversation.

- **Vocabulary**: `docs/vocabulary.md` — the full set of domain terms

When writing or updating JSDoc, use vocabulary terms where they apply — e.g. "Get the next LINE_SIBLING" rather than "Get the next token in the same line". This keeps the code grounded in the same language used in conversation and documentation.

## Architecture narrative

`docs/architecture.md` tells the story of how jsed's modules build on each other — from the foundation (JsedDocument) up through navigation, tokenization, editing, and orchestration. Each section depends only on what came before, so reading top-to-bottom gives you the whole picture.

When explaining jsed to a human, point them to this document first. It's designed to give someone confidence about the system at a high level before they need to look at any code. When making changes that affect how modules depend on each other, update the narrative to keep it accurate.

## Issues

- [ISSUES.md](./docs/ISSUES.md) - issues found along the way
