// Reads and updates KEY=value lines in the repo-root .env (created from .env.example), keeping comments.
import { chmodSync, copyFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs'

// KNOCK_ENV_FILE points tests at a scratch file so they never touch the real .env.
const path = process.env.KNOCK_ENV_FILE
  ? new URL(`file://${process.env.KNOCK_ENV_FILE}`)
  : new URL('../.env', import.meta.url)
const example = new URL('../.env.example', import.meta.url)

export function readEnvFile(): string {
  if (!existsSync(path)) copyFileSync(example, path)
  chmodSync(path, 0o600) // secrets: owner read/write only
  return readFileSync(path, 'utf8')
}

/** Value currently in .env for `key` (empty string if unset). */
export const getEnvValue = (key: string) => readEnvFile().match(new RegExp(`^${key}=([^\\s#]*)`, 'm'))?.[1] ?? ''

/** Sets `key` in .env (and in process.env), preserving any trailing comment. */
export function setEnvValue(key: string, value: string) {
  const text = readEnvFile()
  const re = new RegExp(`^${key}=[^\\s#]*(.*)$`, 'm')
  writeFileSync(path, re.test(text) ? text.replace(re, `${key}=${value}$1`) : `${text.trimEnd()}\n${key}=${value}\n`)
  process.env[key] = value
}
