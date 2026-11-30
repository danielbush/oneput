import { Result } from 'neverthrow';

export type ReadError = 'Expected each source to read without an error';

export function attempt<T>(read: () => T): Result<T, ReadError> {
  return Result.fromThrowable(
    read,
    (): ReadError => 'Expected each source to read without an error'
  )();
}
