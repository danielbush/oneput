# Code

How the code meets [NFR.md](./NFR.md): how it is structured, tested and documented. Package `AGENTS.md` files (`packages/jsed/AGENTS.md`, `packages/oneput/AGENTS.md`) add package rules, and theirs take priority.

## Structure

- Use a deep modules layout: push low-level implementation details into subdirectories and keep top-level surface files clean and focused on major constructs so humans and agents can read the surface without descending into details unless needed.
- Make the file system show the high-level structure and how the parts connect, like lifting the hood of a car and seeing the main parts. Surface the tangible parts and the glue at the top.
- When there is more than one of a tangible thing (for example, layouts), give each its own file under a unifying subdirectory (for example, `layout/`).
- Use `README.md` as a brief map of a directory and its files; add nested `README.md`s for complex subtrees so a reader surveys first and descends only where needed. When adding, moving or removing files or directories, consider updating the nearest `README.md` map to match.
- Sanity tests: does briefly describing the top directories explain how the system works? Can a human point at `foo/bar` in the tree and talk about it meaningfully with an agent without opening the code?
- Put one major class, interface, or value object per file at the surface. Collocate small, closely coupled parameter or return types with the construct they serve (for example, `FooOptions` in `Foo.ts`).
- Name files after their primary construct: use nouns for major classes, types, and value objects; below the deep module line, a file with one main function can use that verb as its filename (for example, `lib/parseToken.ts`). Avoid generic filenames like `utils.ts` or `types.ts`.
- Work with the structure a package already has: apply this layout to new code, and to existing code only when refactoring.
- Use a standard folder layout for declarative AppObjects (screens): `actions.ts` (`createActions`; `setup({ types, actors, guards, actions })`), `machine.ts` (`createMachine`; only `.createMachine({ ... })`), `content.ts` (`content`; `ViewSources`), `appObject.ts` (`createApp`, pairing machine and content), and `__tests__/`. Keep single-route screens inside that route's `apps/` folder; put a screen in `shared/` only when more than one route uses it.
- Style Oneput UI (`stdMenuItem`, flex rows, badges) with semantic `classes` and CSS stylesheets (targeting `.oneput__std-menu-item-*` slots), not inline `style` objects.
- Apply the **class-vs-function test**: use classes when a construct has state, injected dependencies, a lifecycle, or polymorphism (a credible second implementation). Keep pure algorithmic, formatting, or conversion logic as functions — do not wrap a single stateless operation in a class.

## State & Data

- State has one owner. Don't keep a copy of state another part owns (for example whether the menu is open, which Oneput's MenuController owns); read it from the owner, or receive it with the event that needs it. A copy drifts at exactly the moments the owner handles carefully.
- Keep state invariants on the state owner (avoid feature envy): if a method on `A` only reads fields and calls methods on `B` (for example `this.state`), move it onto `B`.
- Prefer meaningful value objects or data groupings over passing loose primitives when related values share validation, normalization, or derived behavior — let consumers ask the value object instead of duplicating that logic. Do not invent value objects for unrelated values or simple scalars with no shared rules or behavior.

## Errors

- Use neverthrow to type check errors not just the happy path.
- If a package is using effect-ts then we use that instead of neverthrow and it will replace a lot of the create-logic in the nullables pattern.

## Nullables

- In general apply use the `nullables-architecture` and `logic-sandwich` skills. This is a way to write code that is highly testable with narrow sociable unit tests with no mocks.

## Tests

- Use sociable unit tests at the top level for happy, sad, and key edge cases, and push exhaustive coverage to the lowest-level operations that own the behavior. Avoid heavily testing intermediate code: it locks in design choices and duplicates top-level tests. Stop and ask before adding intermediate tests.
- Use vitest with the AAA pattern (`// arrange`, `// act`, `// assert` with blank lines between).
  - `// act` should actually perform the action under test, not just await a timer.
  - Use `// act & assert` when they cannot be separated (for example `expect(() => f()).toThrow()`), and omit `// arrange` when there is nothing to arrange.
- Keep tests DAMP: keep each test readable on its own without jumping through layers of helper functions.
- For lower-level operations below the deep module line:
  - use `describe`/`test` for writing most tests
  - keep test descriptions short and case-based rather than descriptive sentences; there may be many cases and long sentences make them harder to scan
  - test edge cases
- For higher-level operations / orchestrations above the deep module line:
  - these tests require more arrangement and are harder to understand; keep test count small and focused
  - use `it` only when the title reads as a sentence after "it"; otherwise `test` is fine
  - test for integration rather than every case: cover the key happy and unhappy paths
  - ask what the most important tests are before writing
- For all tests:
  - Use nullables and narrow sociable unit tests as described by the `nullables-architecture` skill.
  - Never use mocks. Use `.createNull()` dependencies, configurable responses, behavior simulation, and tracked outputs instead of patched methods or fake interaction checks.
  - Never test interactions, call counts, or spy-based expectations; prefer state-based assertions and tracked outputs.
  - When a state change is hidden, emit events or use output tracking to assert against rather than indirect back-door mutations or arbitrary timer waits.
  - **No arbitrary `setTimeout(0)` or settle waits** in tests — wait on an explicit event, state condition (`waitForState` / `reach`), or tracked output instead.
  - **Test Oneput AppObjects against `Controller.createNull()`** using `@oneput/oneput/shared/test` (state assertions, `Pull` reads, tracked outputs) — do not mount Svelte (`mountOneput`) in `jsdom` in consumer tests to re-prove Oneput's renderer.
  - **Split plan from execution inside `packages/oneput`:** compute menu, refresh, and focus plans as pure data tested synchronously (no timers); prove the thin Svelte/DOM boundary once in narrow `packages/oneput` tests without `MutationObserver` waits.
  - **Keep Playwright strictly to simple smoke tests** for a few critical real-browser happy paths (focus/blur, scroll, keyboard/CSS layout) — no complex e2e logic; push all other coverage down into fast Nullables tests.
  - Never write production code to accommodate tests; instead use configurable responses and embedded stubs, even when that means configuring a queue of return values in a nullable dependency.

## Documentation

Write docstrings and comments in short, plain English: one sentence on what the construct is and why it exists — never narrate how it works or list internal states/callers, and omit docstrings on obvious internal helpers. A docstring should only need to change when the construct's purpose or contract changes.

When making code changes, look for opportunities to update docs. We're progressively moving towards a "deep modules" format (from John Ousterhout's *A Philosophy of Software Design*) — modules should have simple interfaces that hide complexity. Applied to documentation, this means progressive disclosure across three layers:

1. **`AGENTS.md` (`CLAUDE.md`)** — the shallowest layer. Package rules, doc pointers, and a compact pointer map to key entry files (no behavioral prose). Agents always see these, so they orient them on where to look. Update them when you add or move a subsystem.

2. **`CONCEPTS.md` (and optional `docs/architecture.md`)** — the conceptual layer for humans and agents. Packages use `docs/CONCEPTS.md` where present (for example `packages/oneput/docs/CONCEPTS.md`) for shared vocabulary and design rationale ("what and why"). A package may also keep `docs/architecture.md` if it needs a dependency narrative (for example `packages/jsed/docs/architecture.md`), but do not duplicate `CONCEPTS.md` or JSDoc.

3. **Source-level JSDoc** — the deepest layer. Module-level doc comments on deep-module entry files and top-level types explain contracts, invariants, and edge cases. This is where agents drill down after being pointed by `AGENTS.md`. When changing a module's behaviour, update its JSDoc to reflect the new design.

The goal over time: a reader (human or agent) can start at any layer and progressively go deeper only as needed. Source files should have enough JSDoc that reading them after being pointed by `AGENTS.md` gives you everything you need, while `CONCEPTS.md` holds the shared mental model and rationale.
