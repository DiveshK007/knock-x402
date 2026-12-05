import Database from 'better-sqlite3'

export type Status = 'VERIFIED' | 'PAID' | 'DELIVERED' | 'REFUNDED' | 'REPLIED'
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
  refundTxId: string | null
  reply: string | null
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
    reply TEXT,
    createdAt INTEGER NOT NULL
  )`)
  return db
}
export type Db = ReturnType<typeof openDb>
