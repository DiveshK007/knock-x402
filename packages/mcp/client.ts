// Drives the real MCP server over stdio, exactly as Claude Desktop does: spawn it, list tools, call knock.
// Run: pnpm mcp:knock <name> "<message>"   (pays from SENDER_KEY in the repo .env)
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'

const [name, ...words] = process.argv.slice(2)
if (!name || !words.length) {
  console.error('usage: pnpm mcp:knock <name> "<message>"')
  process.exit(1)
}
const transport = new StdioClientTransport({
  command: process.execPath,
  args: ['--import', 'tsx', new URL('./index.ts', import.meta.url).pathname],
  env: process.env as Record<string, string>,
})
const client = new Client({ name: 'knock-mcp-client', version: '0.1.0' })
await client.connect(transport)
const { tools } = await client.listTools()
console.log(`MCP tools: ${tools.map((t) => t.name).join(', ')}`)
const res = (await client.callTool({ name: 'knock', arguments: { name, message: words.join(' ') } })) as {
  isError?: boolean
  content: { text: string }[]
}
console.log(res.content.map((c) => c.text).join('\n'))
await client.close()
process.exit(res.isError ? 1 : 0)
