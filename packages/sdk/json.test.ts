import assert from 'node:assert/strict'
import test from 'node:test'
import { fromJson, toJson } from './json'

test('bigints round-trip through JSON', () => {
  const v = { a: 2n ** 200n, b: [1n, 'x', { c: 0n }], d: 3 }
  assert.deepEqual(fromJson(toJson(v)), v)
})
