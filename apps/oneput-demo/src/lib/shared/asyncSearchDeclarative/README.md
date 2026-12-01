# Declarative async search

The async search demo as a declarative AppObject: an XState machine whose states describe what Oneput shows.

- `machine.ts`: states and transitions as data. Each state's `meta.view` sets the layout params, placeholder, `status` slot and menu rows by name. A result row sends `RESULT_ACTIVATED` with its ID.
- `actions.ts`: actions, guards, delays and the `fetchResults` actor that calls the search service.
- `content.ts`: named content: `slot` values, the `menu` for data rows, and `menuItem` builders (`default`, `info`, `result`).
- `appObject.ts`: `createAsyncSearchAppObject` makes a `STACK_MODE` AppObject; `createAsyncSearchApp` makes a routed child (`ROUTED_DECL`).
- `__tests__/appObject.test.ts`: tests through Oneput with a null search service.

The search is a plain service in `../../service/SearchService.ts`.
