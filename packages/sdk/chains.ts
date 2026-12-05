// Chain metadata by id for whatever chain ENS names. Its own module because it imports every viem chain
// (~200 KB): browsers load it on demand (import('@knock/sdk/chains')), Node imports it from the index.
import * as chains from 'viem/chains'

export const chainById = (id: number) => Object.values(chains).find((c) => c.id === id)
export const txUrl = (chainId: number, hash: string) =>
  `${chainById(chainId)?.blockExplorers?.default.url ?? `chain ${chainId}:`}/tx/${hash}`
