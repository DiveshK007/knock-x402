// Registers ENS_NAME (a .eth 2LD) on Sepolia ENSv2 for ENS_OWNER_KEY and points it at the owner's own Permissioned
// Resolver (owner holds every resolver role), so set-records.ts can write. Safe to re-run.
// Run: pnpm tsx scripts/register-ens.ts
// Sources: https://docs.ens.domains/ensv2/eth-registrar (commit-reveal, ERC20 fees, roles),
// https://docs.ens.domains/ensv2/verifiable-factory (resolver proxy deploy, salt scheme),
// https://docs.ens.domains/ensv2/permissioned-resolver ("owning the name does not grant resolver roles").
// Addresses: https://docs.ens.domains/learn/deployments#sepolia-ensv2 (ensdomains/contracts-v2 deployments/sepolia).
import { ensClient } from '@knock/sdk'
import { env } from '@knock/sdk/env'
import { randomBytes } from 'node:crypto'
import { setTimeout as sleep } from 'node:timers/promises'
import {
  createWalletClient,
  encodeAbiParameters,
  encodeFunctionData,
  erc20Abi,
  http,
  isAddressEqual,
  keccak256,
  labelhash,
  parseAbi,
  stringToHex,
  toHex,
  zeroAddress,
  zeroHash,
  type Address,
  type Hex,
} from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { sepolia } from 'viem/chains'
import { normalize } from 'viem/ens'

const REGISTRAR = '0xf633e7fc17e2bbe0d0965d18ec1821dcb754a3d3'
const FACTORY = '0xda70306c98e97ece36f997a21368e53298572991'
const RESOLVER_IMPL = '0x115eb53f0c60696633855f90b138178fb40b2b2c'
// ENS's Sepolia MockUSDC: accepted by the registrar's oracle (isPaymentToken) and has a public mint(to, amount).
const PAY_TOKEN = '0x240b0316df57887dbbe58b586508b19e633a14aa'
const DURATION = 365n * 24n * 3600n
const ALL_ROLES = BigInt(`0x${'1'.repeat(64)}`) // every role + its admin, as in the Verifiable Factory docs example
const WRITE_ROLES = (1n << 0n) | (1n << 4n) | (1n << 24n) // ROLE_SET_ADDRESS | ROLE_SET_TEXT | ROLE_SET_DATA

const abi = parseAbi([
  'function ETH_REGISTRY() view returns (address)',
  'function MIN_COMMITMENT_AGE() view returns (uint64)',
  'function isAvailable(string label) view returns (bool)',
  'function getRegisterPrice(string label, uint64 duration, address paymentToken) view returns (uint256 base, uint256 premium)',
  'function makeCommitment(string label, address owner, bytes32 secret, address subregistry, address resolver, uint64 duration, bytes32 referrer) pure returns (bytes32)',
  'function commit(bytes32 commitment)',
  'function commitmentAt(bytes32 commitment) view returns (uint64)',
  'function register(string label, address owner, bytes32 secret, address subregistry, address resolver, uint64 duration, address paymentToken, bytes32 referrer) returns (uint256)',
  'function findOwner(string label) view returns (address)',
  'function getResolver(string label) view returns (address)',
  'function setResolver(uint256 anyId, address resolver)',
  'function predictProxyAddress(address deployer, uint256 salt) view returns (address)',
  'function deployProxy(address implementation, uint256 salt, bytes data) returns (address)',
  'function initialize((address account, uint256 roleBitmap)[] grants, bytes[] calls)',
  'function hasRootRoles(uint256 roleBitmap, address account) view returns (bool)',
  'function mint(address to, uint256 amount)',
])

const name = normalize(env('ENS_NAME'))
const [label, tld, ...rest] = name.split('.')
if (tld !== 'eth' || rest.length) throw new Error(`${name} is not a .eth second-level name`)
const account = privateKeyToAccount(env('ENS_OWNER_KEY') as Hex)
const rpc = process.env.SEPOLIA_RPC_URL
const client = ensClient(rpc)
const wallet = createWalletClient({ account, chain: sepolia, transport: http(rpc) })
const me = account.address

async function wait(what: string, hash: Hex) {
  const r = await client.waitForTransactionReceipt({ hash })
  console.log(`${what}: ${r.status} https://sepolia.etherscan.io/tx/${hash}`)
  if (r.status !== 'success') throw new Error(`${what} reverted`)
}
const writable = (resolver: Address) =>
  client
    .readContract({ address: resolver, abi, functionName: 'hasRootRoles', args: [WRITE_ROLES, me] })
    .catch(() => false) // not a Permissioned Resolver

const registry = await client.readContract({ address: REGISTRAR, abi, functionName: 'ETH_REGISTRY' })
const holder = await client.readContract({ address: registry, abi, functionName: 'findOwner', args: [label] })
const owned = isAddressEqual(holder, me)
if (!owned && !(await client.readContract({ address: REGISTRAR, abi, functionName: 'isAvailable', args: [label] })))
  throw new Error(`${name} is not available (owner ${holder})`)

// 1. The owner's resolver. Salt scheme keccak256("OwnedResolver", owner, version): one resolver per account.
const salt = BigInt(
  keccak256(
    encodeAbiParameters(
      [{ type: 'bytes32' }, { type: 'address' }, { type: 'uint256' }],
      [keccak256(stringToHex('OwnedResolver')), me, 0n],
    ),
  ),
)
const resolver = await client.readContract({
  address: FACTORY,
  abi,
  functionName: 'predictProxyAddress',
  args: [me, salt],
})
if (await client.getCode({ address: resolver })) console.log(`resolver ${resolver} already deployed`)
else {
  const init = encodeFunctionData({
    abi,
    functionName: 'initialize',
    args: [[{ account: me, roleBitmap: ALL_ROLES }], []],
  })
  await wait(
    `deploy resolver ${resolver}`,
    await wallet.writeContract({
      address: FACTORY,
      abi,
      functionName: 'deployProxy',
      args: [RESOLVER_IMPL, salt, init],
    }),
  )
}

// 2. The name.
if (owned) {
  const current = await client.readContract({ address: registry, abi, functionName: 'getResolver', args: [label] })
  console.log(`${name} already owned by ${me}: skipping registration`)
  if (await writable(current)) console.log(`its resolver ${current} is writable by the owner`)
  else
    // Registration grants ROLE_SET_RESOLVER to the owner.
    await wait(
      `setResolver ${current} -> ${resolver}`,
      await wallet.writeContract({
        address: registry,
        abi,
        functionName: 'setResolver',
        args: [BigInt(labelhash(label)), resolver],
      }),
    )
} else {
  const [base, premium] = await client.readContract({
    address: REGISTRAR,
    abi,
    functionName: 'getRegisterPrice',
    args: [label, DURATION, PAY_TOKEN],
  })
  const cost = base + premium
  const balance = await client.readContract({
    address: PAY_TOKEN,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: [me],
  })
  if (balance < cost)
    await wait(
      `mint ${cost - balance} test USDC (6 decimals)`,
      await wallet.writeContract({ address: PAY_TOKEN, abi, functionName: 'mint', args: [me, cost - balance] }),
    )
  const allowance = await client.readContract({
    address: PAY_TOKEN,
    abi: erc20Abi,
    functionName: 'allowance',
    args: [me, REGISTRAR],
  })
  if (allowance < cost)
    await wait(
      `approve ${cost} test USDC to the registrar`,
      await wallet.writeContract({
        address: PAY_TOKEN,
        abi: erc20Abi,
        functionName: 'approve',
        args: [REGISTRAR, cost],
      }),
    )

  const secret = toHex(randomBytes(32))
  const commitment = await client.readContract({
    address: REGISTRAR,
    abi,
    functionName: 'makeCommitment',
    args: [label, me, secret, zeroAddress, resolver, DURATION, zeroHash],
  })
  await wait(
    'commit',
    await wallet.writeContract({ address: REGISTRAR, abi, functionName: 'commit', args: [commitment] }),
  )
  const [at, minAge] = await Promise.all([
    client.readContract({ address: REGISTRAR, abi, functionName: 'commitmentAt', args: [commitment] }),
    client.readContract({ address: REGISTRAR, abi, functionName: 'MIN_COMMITMENT_AGE' }),
  ])
  // register() reverts CommitmentTooNew until block.timestamp >= commit time + MIN_COMMITMENT_AGE; gas estimation
  // runs against the latest block, so wait on chain time, not the local clock.
  console.log(`waiting ${minAge}s (MIN_COMMITMENT_AGE) before revealing...`)
  while ((await client.getBlock()).timestamp < at + minAge) await sleep(4000)
  await wait(
    `register ${name} for ${DURATION / 86400n} days`,
    await wallet.writeContract({
      address: REGISTRAR,
      abi,
      functionName: 'register',
      args: [label, me, secret, zeroAddress, resolver, DURATION, PAY_TOKEN, zeroHash],
    }),
  )
}

// What clients will see: the Universal Resolver must find a resolver the owner can write.
const found = await client.getEnsResolver({ name })
if (!(await writable(found))) throw new Error(`${name} resolves to ${found}, which ${me} cannot write`)
console.log(`${name} -> resolver ${found} (owner ${me})`)
console.log(`https://sepolia.app.ens.domains/${name}  https://sepolia.etherscan.io/address/${found}`)
