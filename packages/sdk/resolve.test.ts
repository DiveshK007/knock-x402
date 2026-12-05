import assert from 'node:assert/strict'
import test from 'node:test'
import { encodeEvmAsset, parsePaymentPreference } from './resolve'

// Example vector from ENSIP-31: USDC on Ethereum, USDC on Base, native ETH on Ethereum.
const example =
  '0x00010000010114a0b86991c6218b36c1d19d4a2e9eb0ce3606eb480001000002210514833589fcd6edb6e08f4c7c32d4f71b54bda0291300010000010100'

test('parses the ENSIP-31 example', () => {
  const e = parsePaymentPreference(example)
  assert.equal(e.length, 3)
  assert.deepEqual(e[1], { chainType: 0, chainId: 8453, token: '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913' })
  assert.equal(e[2].token, undefined) // native ETH chain identifier
})

test('encodes like the ENSIP-31 example and round-trips 3-byte chain ids', () => {
  assert.equal(
    encodeEvmAsset(8453, '0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913'),
    '0x0001000002210514833589fcd6edb6e08f4c7c32d4f71b54bda02913',
  )
  const token = '0x1111111111111111111111111111111111111111' // dummy; 11155420 needs 3 bytes
  assert.deepEqual(parsePaymentPreference(encodeEvmAsset(11155420, token)), [
    { chainType: 0, chainId: 11155420, token },
  ])
})

test('rejects the whole record if any entry is malformed', () => {
  assert.throws(() => parsePaymentPreference(`${example}0001`))
})
