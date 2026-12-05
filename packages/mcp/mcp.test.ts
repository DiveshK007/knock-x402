// Spawns the real server over stdio and talks MCP to it. Uses a throwaway key: nothing is paid.
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js'
import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { generatePrivateKey } from 'viem/accounts'

const transport = new StdioClientTransport({
  command: process.execPath,
  args: ['--import', 'tsx', new URL('./index.ts', import.meta.url).pathname],
  env: { ...process.env, SENDER_KEY: generatePrivateKey() } as Record<string, string>,
})
const client = new Client({ name: 'knock-test', version: '0.0.0' })
after(() => client.close())

test('exposes knock({ name, message }) and resolves the name live before paying', async () => {
  await client.connect(transport)
  const { tools } = await client.listTools()
  const tool = tools.find((t) => t.name === 'knock')
  assert.ok(tool)
  assert.deepEqual(Object.keys(tool.inputSchema.properties ?? {}).sort(), ['message', 'name'])
  // A real Sepolia name without knock records: the tool must refuse before any payment.
  const res = (await client.callTool({ name: 'knock', arguments: { name: 'nick.eth', message: 'hi' } })) as {
    isError?: boolean
    content: { text: string }[]
  }
  assert.equal(res.isError, true)
  assert.match(res.content[0].text, /missing knock records/)
})
