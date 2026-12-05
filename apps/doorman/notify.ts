// Telegram via grammY (https://grammy.dev). Optional: without TELEGRAM_BOT_TOKEN/TELEGRAM_CHAT_ID it only logs.
import { Bot, InlineKeyboard } from 'grammy'

const token = process.env.TELEGRAM_BOT_TOKEN?.trim()
const chatId = process.env.TELEGRAM_CHAT_ID?.trim()
const bot = token ? new Bot(token) : undefined

export const telegramConfigured = Boolean(bot && chatId)

export const untilText = (releaseTime: number, now = Date.now() / 1000) => {
  const s = Math.max(0, Math.floor(releaseTime - now))
  return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`
}

export async function notify(text: string, link?: string) {
  if (!bot || !chatId) return void console.log(`[telegram not configured]\n${text}${link ? `\n${link}` : ''}`)
  // Telegram rejects URL buttons for localhost/http links, so the link is always in the text too.
  // "Open in Phantom" opens the page inside Phantom's in-app browser, where the owner's wallet is injected.
  // Source: https://docs.phantom.com/phantom-deeplinks/other-methods/browse (phantom.com/ul/browse/<url>?ref=<ref>)
  const phantom = (url: string) =>
    `https://phantom.com/ul/browse/${encodeURIComponent(url)}?ref=${encodeURIComponent(new URL(url).origin)}`
  const button = link?.startsWith('https://')
    ? {
        reply_markup: new InlineKeyboard()
          .url('Open in Phantom (approve)', phantom(link))
          .row()
          .url('Open in browser', link),
      }
    : {}
  await bot.api.sendMessage(chatId, link ? `${text}\n${link}` : text, button)
}
