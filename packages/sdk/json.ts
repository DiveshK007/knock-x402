// JSON that survives bigints (typed data and meta-transactions are full of uint256). Browser-safe.
export const toJson = (v: unknown) =>
  JSON.stringify(v, (_, x) => (typeof x === 'bigint' ? { $bigint: x.toString() } : x))
export const fromJson = <T = unknown>(s: string): T =>
  JSON.parse(s, (_, x) => (x && typeof x === 'object' && typeof x.$bigint === 'string' ? BigInt(x.$bigint) : x))
