/**
 * Strict narrowing for authored JSON.
 *
 * Every failure names the full path into the file: a typo in content is
 * otherwise invisible until it quietly changes balance or blocks a drive three
 * milestones later. Same pattern as the interior loader.
 */

export function fail(message: string): never {
  throw new Error(`NIGHTSHIFT: ${message}`)
}

export function asRecord(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    fail(`${path} must be an object`)
  }
  return value as Record<string, unknown>
}

export function asArray(value: unknown, path: string): readonly unknown[] {
  if (!Array.isArray(value)) fail(`${path} must be an array`)
  return value
}

export interface NumberOptions {
  readonly integer?: boolean
  readonly min?: number
  readonly max?: number
}

export function asNumber(value: unknown, path: string, options: NumberOptions = {}): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) fail(`${path} must be a finite number`)
  if (options.integer === true && !Number.isInteger(value)) fail(`${path} must be a whole number`)
  if (options.min !== undefined && value < options.min) fail(`${path} must be at least ${options.min}`)
  if (options.max !== undefined && value > options.max) fail(`${path} must be at most ${options.max}`)
  return value
}

export function asString(value: unknown, path: string, pattern?: RegExp): string {
  if (typeof value !== 'string' || value.length === 0) fail(`${path} must be a non-empty string`)
  if (pattern !== undefined && !pattern.test(value)) fail(`${path} "${value}" must match ${pattern.source}`)
  return value
}

/** Ids are kebab-case so they can double as DOM ids and data attribute values later. */
export function asId(value: unknown, path: string): string {
  return asString(value, path, /^[a-z0-9]+(?:-[a-z0-9]+)*$/)
}
