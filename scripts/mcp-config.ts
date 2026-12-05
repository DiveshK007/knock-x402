// Prints the Claude Desktop config entry for the knock MCP server, with this machine's absolute paths.
// Paste it into ~/Library/Application Support/Claude/claude_desktop_config.json (macOS) under "mcpServers".
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
console.log(
  JSON.stringify(
    {
      mcpServers: {
        knock: {
          command: process.execPath,
          args: [`${root}node_modules/tsx/dist/cli.mjs`, `${root}packages/mcp/index.ts`],
        },
      },
    },
    null,
    2,
  ),
)
