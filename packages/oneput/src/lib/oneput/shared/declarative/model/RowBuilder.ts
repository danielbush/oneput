import type { MaybePull } from '../../../lib/pull.js';
import type { MenuItem } from '../../../types.js';
import type { InheritedName, Live, Slot } from './Slot.js';

type OptionalName<Types> = {
  [Name in keyof Types]: undefined extends Types[Name] ? Name : never;
}[keyof Types];

/** Makes keys whose type includes `undefined` optional. */
export type OptionalUndefined<Types> = {
  [Name in Exclude<keyof Types, OptionalName<Types>>]: Types[Name];
} & { [Name in OptionalName<Types>]?: Types[Name] };

export type ParamMap = Record<string, Slot<unknown> | Live<unknown>>;

/** The type that a view gives for a param. */
type ParamType<Param> = Param extends Live<infer T> ? T : Param extends Slot<infer T> ? T : never;

/** The type that `build` receives for a param. */
type BuildType<Param> = Param extends Live<infer T> ? MaybePull<T> : ParamType<Param>;

/**
 * Defines a menu row builder registered under `sources.menuItem`.
 * `activate` is passed when the row declares `send`.
 */
export type RowBuilder<Params extends ParamMap = ParamMap> = {
  params: Params;
  build(
    row: {
      id: string;
      params: OptionalUndefined<{ [Name in keyof Params]: BuildType<Params[Name]> }>;
    },
    activate?: () => void
  ): MenuItem;
};

/**
 * Defines a {@link RowBuilder}. Params are required on rows unless their type
 * includes `undefined` (e.g. `slot<string | undefined>()`). Declare each param
 * with {@link slot}, or with {@link live} to update it without a menu rebuild.
 */
export function rowBuilder<Params extends ParamMap>(
  builder: RowBuilder<Params> & {
    params: { [Name in keyof Params & InheritedName]: never };
  }
): RowBuilder<Params> {
  return builder;
}

export type RowBuilders = Record<string, RowBuilder>;

export type RowParams<Builders extends RowBuilders> = {
  [Name in keyof Builders]: {
    [Param in keyof Builders[Name]['params']]: ParamType<Builders[Name]['params'][Param]>;
  };
};
