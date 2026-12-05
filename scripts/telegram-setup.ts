// Finds your Telegram chat id for TELEGRAM_BOT_TOKEN and writes TELEGRAM_CHAT_ID to .env, then sends a test message.
// Run: pnpm telegram:setup   (after creating the bot with @BotFather and putting its token in .env)
// Bot API: https://core.telegram.org/bots/api (getMe, getUpdates, sendMessage)
import { env } from '@knock/sdk/env'
import { setEnvValue } from './dotenv'

const token = env('TELEGRAM_BOT_TOKEN')
const call = async <T>(method: string, body: object = {}): Promise<T> => {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = (await res.json()) as { ok: boolean; result: T; description?: string }
  if (!data.ok) throw new Error(`Telegram ${method}: ${data.description}`)
  return data.result
}

const me = await call<{ username: string }>('getMe')
console.log(`bot @${me.username} is valid. Open https://t.me/${me.username} and send it any message (e.g. /start)…`)
let chatId: number | undefined
for (let i = 0; i < 300 && !chatId; i++) {
  const updates = await call<{ message?: { chat: { id: number } } }[]>('getUpdates', { timeout: 2 })
  chatId = updates.filter((u) => u.message).at(-1)?.message?.chat.id
}
if (!chatId) throw new Error('no message received in 10 minutes: send your bot a message and run this again')
setEnvValue('TELEGRAM_CHAT_ID', String(chatId))
await call('sendMessage', { chat_id: chatId, text: 'Knock is connected. New knocks will arrive here.' })
console.log(`TELEGRAM_CHAT_ID=${chatId} written to .env; test message sent.`)
