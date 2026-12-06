// Everything the doorman reads from its environment (DB_PATH and PORT are set by the host or the Dockerfile).
export const DOORMAN_KEYS = [
  'ENS_NAME',
  'DOORMAN_KEY',
  'VAULT_ADDRESS',
  'FACILITATOR_URL',
  'PUBLIC_BASE_URL',
  'TELEGRAM_BOT_TOKEN',
  'TELEGRAM_CHAT_ID',
  'SEPOLIA_RPC_URL',
  'BASE_SEPOLIA_RPC_URL',
]
