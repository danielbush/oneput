# Review

Checkable rules: how to tell that work was done well. Work must also follow the practices in CODE.md. Workers check against this file and CODE.md before reporting; reviewers review against both.

## Parsimony and kaizen

- Be reluctant to add new constructs to the code unless you really have to.
- Always look to make use of what is there to build the new behaviour or feature.
- If what is there is not quite enough, make it better.
- When an inline fix guards against a recurring trap in a low-level API, put it in the shared helper catalog even with one caller — otherwise the next caller will hit the same trap.

## Scepticism

- Push back: do we need this? Can't we do it with X already?

## Strong foundations

- Simple is good; easy is bad.
- No workarounds, no compromises.
- Do not preserve obsolete prototypes, schemas, APIs or tests unless explicitly requested.
- Step back and rethink if we are going down the wrong path.
- Flag any file (especially composition roots like `init.ts`/`main.ts` or view files like `content.ts`) that is accumulating unrelated responsibilities; break out a named module and update the nearest `README.md` directory map.
- Flag domain logic placed in UI or host packages (zero UI imports) and consumers that accept a wider object than they actually read — move the logic to its owning package and narrow the input type.
- Keep filenames aligned with their directory convention (nouns vs verbs), comments in plain English, and names free of UI verbs in domain code, invented jargon not in CONCEPTS.md, or hardcoded product names in generic helpers.

## Tests

- Tests stay fast: check the run's slowest tests. A unit test over 100ms needs a stated reason; a slow refusal or validation usually means the work happens before the check. Projects set a low per-test timeout so a slow test fails every time instead of now and then.
- Flag tests that boot more machinery than the unit under test needs, duplicate test harnesses across files, or introduce bespoke test fakes instead of the module's single Nullables `layerNull`/`createNull`.

## Before you report work as done

- Check the work against this file and CODE.md.
- In the report, list the paths you did not test, and why.
- Work is ready only after a second reviewer (another agent or model) has checked it against this file and CODE.md.

## Project-specific rules

<rules for this project's tools and patterns, eg "State machines (XState)">
