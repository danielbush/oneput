# Review

Checkable rules: how to tell that work was done well. Work must also follow the practices in [CODE.md](./CODE.md). Workers check against this file and CODE.md before reporting; reviewers review against both.

## Parsimony and kaizen

- Be reluctant to add new constructs to the code unless you really have to.
- Always look to make use of what is there to build the new behaviour or feature.
- If what is there is not quite enough, make it better.
- When an inline fix guards against a recurring trap in a low-level API (such as raw `.children` leaking `IGNORABLE` nodes), put it in the shared helper catalog even with one caller — otherwise the next caller will hit the same trap.

## Scepticism

- Push back: do we need this? Can't we do it with X already?

## Strong foundations

- Simple is good; easy is bad.
- No workarounds, no compromises.
- Don't make code fit with a fallback, default or extra API: for example `?? ''` for a value the design should guarantee, or a second getter beside one that gives the wrong answer. Change the design or the upstream code so the case can't arise; if you can't, stop and report it.
- Do not preserve obsolete prototypes, schemas, APIs or tests unless explicitly requested.
- Step back and rethink if we are going down the wrong path.
- Flag any file (especially composition roots like `init.ts`/`main.ts` or view files like `content.ts`) that is accumulating unrelated responsibilities; break out a named module and update the nearest `README.md` directory map.
- Flag domain logic placed in UI or host packages (zero UI imports) and consumers that accept a wider object than they actually read — move the logic to its owning package and narrow the input type.
- Keep filenames aligned with their directory convention (nouns vs verbs), comments in plain English, and names free of UI verbs in domain code, invented jargon not in CONCEPTS.md, or hardcoded product names in generic helpers.

## Tests

- Unit tests stay fast: a unit test over 100ms needs a stated reason. Each unit-test project sets `testTimeout: 1000`.
- New or changed low-level ops below the deep-module line have short, case-based edge-case tests in their own `__tests__/`; higher-level tests stay small and integration-focused (see `CODE.md`).
- Flag tests that boot more machinery than the unit under test needs, duplicate test harnesses across files, or introduce bespoke test fakes instead of the module's single Nullables `layerNull`/`createNull`.

## Before you report work as done

- Check the work against this file and CODE.md.
- In the report, list the paths you did not test, and why.
- In the report, list every guard, fallback or workaround you added or kept, with the case that needs it.
- Work is ready only after a second reviewer (another agent or model) has checked it against this file and CODE.md.

## State machines (XState)

- Test every path, including after a wait. For each state that waits (for example `loading`), test where the machine ends up once the wait is over, for each way into that state.
- The machine config holds only literals, so the VS Code XState extension can draw it: no spreads, no shared constants, no identifiers such as `undefined` as values. Leave an optional context key out instead of setting it to `undefined`. Inline `input`/`context`/`params` functions are fine; an inline `params` function narrows the event, so a named action can take typed params instead of calling `assertEvent`.
- One named guard per case; a guard checks one thing, and its name says what.
- A `description` on every state and transition, in plain words.
- Forwarding an event to a child actor is an explicit action (`sendTo`), never implicit.
- Never commit an `// @xstate-layout` comment.

## jsed

- Live DOM nodes contain transient retention markers (`jsed-deleted-*`) and temporary `.jsed-selection` wrappers alongside authored content; filter `.children` / `.childNodes` / raw sibling walks with taxonomy predicates (`isLineSibling`, `isToken`, `isAnchor`, `isFocusable`) instead of assuming every element is authored.
- Match the directory's one-op-per-file layout (e.g. `packages/jsed/src/lib/ops/focusable/<op>.ts`) rather than piggybacking a new op onto an adjacent file.
