// Writes seed.json (every knock) to move the doorman's history to a fresh host; the doorman imports it at boot
// into an empty database. It holds messages, so it is gitignored. Run: pnpm doorman:export
import { writeFileSync } from 'node:fs'
import { openDb } from './db'

const db = openDb(process.env.DB_PATH || new URL('knock.sqlite', import.meta.url).pathname)
const rows = db.prepare('SELECT * FROM knocks ORDER BY createdAt').all()
writeFileSync(new URL('seed.json', import.meta.url), JSON.stringify(rows))
console.log(`apps/doorman/seed.json: ${rows.length} knocks`)
