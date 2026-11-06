/**
 * Minimal test harness.
 *
 * No dependency and no globals: the runner loads every `*.test.ts` through
 * Vite's SSR pipeline, then calls `runRegistered()`. Most tests are synchronous
 * on purpose — the simulation is turn-based, so there is nothing to await — but
 * the M7 bark transport is asynchronous by definition, so a test may return a
 * promise and the runner awaits it in order.
 */

type TestFn = () => void | Promise<void>

interface RegisteredTest {
  readonly name: string
  readonly fn: TestFn
}

const registry: RegisteredTest[] = []

export function test(name: string, fn: TestFn): void {
  registry.push({ name, fn })
}

export function assert(condition: unknown, message: string): void {
  if (!condition) throw new Error(message)
}

export function assertEqual<T>(actual: T, expected: T, message: string): void {
  if (actual !== expected) {
    throw new Error(`${message}: expected ${String(expected)}, got ${String(actual)}`)
  }
}

export function assertThrows(fn: () => void, pattern: string, message: string): void {
  let threw = false
  try {
    fn()
  } catch (error) {
    threw = true
    const text = error instanceof Error ? error.message : String(error)
    if (pattern !== '' && !text.includes(pattern)) {
      throw new Error(`${message}: threw "${text}", expected it to mention "${pattern}"`)
    }
  }
  if (!threw) throw new Error(`${message}: expected a throw`)
}

/** Runs every registered test, prints a report, returns the failure count. */
export async function runRegistered(): Promise<number> {
  let passed = 0
  const failures: string[] = []
  for (const { name, fn } of registry) {
    try {
      await fn()
      passed += 1
      console.log(`  ok   ${name}`)
    } catch (error) {
      failures.push(name)
      const message = error instanceof Error ? error.message : String(error)
      console.log(`  FAIL ${name}\n         ${message}`)
    }
  }
  const total = registry.length
  console.log(`\n${passed}/${total} tests passed`)
  return failures.length
}
