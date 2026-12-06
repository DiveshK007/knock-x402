import Database from 'better-sqlite3'

// REPLYING: the refund is cancelled on chain but the fee's release to the owner has not landed yet (retryable).
export type Status = 'VERIFIED' | 'PAID' | 'DELIVERED' | 'REPLYING' | 'REFUNDED' | 'REPLIED'
export type Knock = {
  id: string
  sender: string // payer address, taken from the verified payment (refunds go here)
  claimedFrom: string // the "from" field the sender typed
  fromName: string | null
  replyTo: string | null
  message: string
  amount: string // token base units
  paymentNonce: string // EIP-3009 nonce: UNIQUE, so one payment can only buy one knock
  paymentTx: string | null
  status: Status
  refundTxId: string | null // Bloxchain ledger txId of the time-locked refund request
  refundRequestTx: string | null
  releaseTime: number | null // unix seconds when the delayed refund becomes approvable
  actionTxs: string | null // JSON array of tx hashes from the owner's Ignore/Reply
  releaseTx: string | null // the Reply's release broadcast, so a retry can see whether it already landed
  notifiedAt: number | null // when Telegram was told (null = retry)
  senderEns: string | null // ENS name verified against the payer (claimed name that resolves to it, or its primary name)
  reply: string | null
  public: number // 1 = sender allows message (and reply) on the public feed once replied
  createdAt: number
}

export function openDb(path: string) {
  const db = new Database(path)
  db.pragma('journal_mode = WAL')
  db.exec(`CREATE TABLE IF NOT EXISTS knocks (
    id TEXT PRIMARY KEY,
    sender TEXT NOT NULL,
    claimedFrom TEXT NOT NULL,
    fromName TEXT,
    replyTo TEXT,
    message TEXT NOT NULL,
    amount TEXT NOT NULL,
    paymentNonce TEXT NOT NULL UNIQUE,
    paymentTx TEXT,
    status TEXT NOT NULL,
    refundTxId TEXT,
    refundRequestTx TEXT,
    releaseTime INTEGER,
    actionTxs TEXT,
    releaseTx TEXT,
    notifiedAt INTEGER,
    senderEns TEXT,
    reply TEXT,
    public INTEGER NOT NULL DEFAULT 0,
    createdAt INTEGER NOT NULL
  )`)
  // Columns added after the first live deploys: add them to older databases in place.
  const have = new Set((db.prepare('PRAGMA table_info(knocks)').all() as { name: string }[]).map((c) => c.name))
  for (const [col, type] of [
    ['releaseTx', 'TEXT'],
    ['notifiedAt', 'INTEGER'],
    ['senderEns', 'TEXT'],
  ])
    if (!have.has(col)) db.exec(`ALTER TABLE knocks ADD COLUMN ${col} ${type}`)
  return db
}

/** Moves the history to a fresh host (e.g. an ephemeral Space): imports exported rows only into an empty database. */
export function seedIfEmpty(db: ReturnType<typeof openDb>, rows: Knock[]) {
  if ((db.prepare('SELECT COUNT(*) AS n FROM knocks').get() as { n: number }).n > 0) return 0
  const cols = (db.prepare('PRAGMA table_info(knocks)').all() as { name: string }[]).map((c) => c.name)
  const insert = db.prepare(`INSERT INTO knocks (${cols.join(',')}) VALUES (${cols.map((c) => '@' + c).join(',')})`)
  db.transaction(() =>
    rows.forEach((r) => insert.run(Object.fromEntries(cols.map((c) => [c, r[c as keyof Knock] ?? null])))),
  )()
  return rows.length
}
export type Db = ReturnType<typeof openDb>
