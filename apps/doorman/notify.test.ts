import assert from 'node:assert/strict'
import test from 'node:test'
import { untilText } from './notify'

test('time-lock countdown reads like the spec ("23h 59m")', () => {
  assert.equal(untilText(1000 + 86_340, 1000), '23h 59m')
  assert.equal(untilText(1000, 2000), '0h 0m') // already approvable
})
