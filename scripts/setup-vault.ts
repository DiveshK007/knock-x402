// Vault setup from the owner's phone, without clicking through the Bloxchain Platform (Issue 3).
// Serves one page through a Cloudflare quick tunnel (no account). Open it in your phone wallet's browser:
//   1. "Deploy vault": your wallet sends the official BasicFactory mint (owner = you, broadcaster = doorman, 1-day lock)
//   2. "Configure": your wallet signs 2 EIP-712 messages (USDC allowlist; DOORMAN role + grants + gates);
//      the doorman key submits them. Your key never leaves the phone.
// Writes VAULT_ADDRESS to .env when the mint lands. Run: pnpm setup-vault
import { env } from '@knock/sdk/env'
import { TIME_LOCK_SEC, mintVaultTx, openVault, type MetaTransaction } from '@knock/sdk/vault'
import { BasicFactory } from '@bloxchain/sdk'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import {
  createPublicClient,
  getAddress,
  http,
  isAddressEqual,
  isHex,
  serializeTypedData,
  toHex,
  type Address,
  type Hex,
  type PublicClient,
} from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { baseSepolia, sepolia } from 'viem/chains'
import { setEnvValue } from './dotenv'

// Base Sepolia's L1StandardBridge on Ethereum Sepolia. Source: https://docs.base.org/base-chain/network-information/base-contracts
// ("Ethereum Testnet (Sepolia)" table). Its receive() deposits a plain ETH send to the sender's address on Base Sepolia
// (verified on a Sepolia fork: ETHDepositInitiated(from = to = sender)).
const BASE_SEPOLIA_L1_BRIDGE = '0xfd0Bf71F60660E2f608ed56e1659C450eB113120'
const MIN_DEPLOY_GAS = 500_000_000_000_000n // 0.0005 ETH covers the 16.7M-gas limit at Base Sepolia prices
const chain = baseSepolia // where the vault lives (the ENS payment-preference written later by set-records)
const rpcUrl = process.env.BASE_SEPOLIA_RPC_URL || undefined
const owner = getAddress(env('OWNER_ADDRESS'))
const doorman = privateKeyToAccount(env('DOORMAN_KEY') as Hex)
// Recovery can take ownership of the vault after the time lock, so it must be a separate wallet you keep offline
// (Bloxchain: "a cold wallet or a trusted party"), never a hot key from this .env.
const recovery = getAddress(env('RECOVERY_ADDRESS'))
const hot = [owner, doorman.address, privateKeyToAccount(env('ENS_OWNER_KEY') as Hex).address]
if (process.env.SENDER_KEY) hot.push(privateKeyToAccount(process.env.SENDER_KEY as Hex).address)
if (hot.some((a) => isAddressEqual(a, recovery)))
  throw new Error('RECOVERY_ADDRESS must be a separate wallet (not the owner, doorman, ENS owner or sender)')
const token = getAddress(env('USDC_BASE_SEPOLIA'))
const pc = createPublicClient({ chain, transport: http(rpcUrl) })
const explorer = chain.blockExplorers.default.url
let vaultAddress = process.env.VAULT_ADDRESS ? getAddress(process.env.VAULT_ADDRESS) : undefined
// Each preparation waits under its own token (5-minute deadline), so a stranger's prepare cannot discard the owner's.
const pending = new Map<string, { unsigned: MetaTransaction[]; at: number }>()
const PREP_MS = 5 * 60 * 1000

const open = (a: Address) => openVault({ address: a, chain, account: doorman, rpcUrl })
const deployed = async (a?: Address) => !!a && ((await pc.getCode({ address: a })) ?? '0x').length > 2
const problems = async () =>
  (await open(vaultAddress!).check({ owner, doorman: doorman.address, token, timeLockSec: TIME_LOCK_SEC })) as string[]

async function route(req: IncomingMessage, body: Record<string, unknown>) {
  switch (`${req.method} ${req.url}`) {
    case 'GET /api/info': {
      const isDeployed = await deployed(vaultAddress)
      return {
        owner,
        doorman: doorman.address,
        recovery,
        chainId: toHex(chain.id),
        chainName: chain.name,
        rpc: chain.rpcUrls.default.http[0],
        explorer,
        vault: isDeployed ? vaultAddress : null,
        problems: isDeployed ? await problems() : null,
        // Gas for the ~16M-gas deploy: if the owner has none on Base Sepolia, the page offers to bridge some from
        // Ethereum Sepolia through Base's official bridge (a plain ETH send credits the same address on L2).
        needsGas: !isDeployed && (await pc.getBalance({ address: owner })) < MIN_DEPLOY_GAS,
        l1: {
          chainId: toHex(sepolia.id),
          explorer: sepolia.blockExplorers.default.url,
          bridge: BASE_SEPOLIA_L1_BRIDGE,
        },
      }
    }
    case 'POST /api/mint': {
      const tx = mintVaultTx(chain.id, { owner, doorman: doorman.address, recovery })
      return { from: owner, to: tx.to, data: tx.data, gas: toHex(tx.gas) }
    }
    case 'POST /api/minted': {
      if (!isHex(body.hash)) throw new Error('hash required')
      const receipt = await pc.waitForTransactionReceipt({ hash: body.hash })
      // Only the official factory's mint, sent by the owner, may set VAULT_ADDRESS: a stranger who finds this URL
      // must not be able to point Knock at a look-alike contract that merely claims owner() == you.
      const officialFactory = mintVaultTx(chain.id, { owner, doorman: doorman.address, recovery }).to
      if (!receipt.to || !isAddressEqual(receipt.to, officialFactory) || !isAddressEqual(receipt.from, owner))
        throw new Error('not a mint from the official BasicFactory sent by the owner')
      const factory = new BasicFactory(pc as PublicClient, undefined, officialFactory, chain)
      const minted = factory.cloneAddressFromReceipt(receipt)
      if (receipt.status !== 'success' || !minted) throw new Error(`mint failed: ${explorer}/tx/${body.hash}`)
      if (getAddress(await open(minted).guard.owner()) !== owner) throw new Error('minted vault has a different owner')
      vaultAddress = getAddress(minted)
      setEnvValue('VAULT_ADDRESS', vaultAddress)
      console.log(`vault deployed: ${explorer}/address/${vaultAddress} (VAULT_ADDRESS written to .env)`)
      return { vault: vaultAddress }
    }
    case 'POST /api/config/prepare': {
      if (!(await deployed(vaultAddress))) throw new Error('deploy the vault first')
      const prepared = await open(vaultAddress!).configureVault(owner, token)
      for (const [t, p] of pending) if (Date.now() - p.at > PREP_MS) pending.delete(t)
      const prepToken = randomUUID() // only this caller can submit these payloads
      pending.set(prepToken, { unsigned: prepared.map((p) => p.unsigned), at: Date.now() })
      // serializeTypedData adds the EIP712Domain type and stringifies bigints: what eth_signTypedData_v4 expects.
      return {
        token: prepToken,
        typedData: prepared.map((p) => serializeTypedData(p.typedData as Parameters<typeof serializeTypedData>[0])),
      }
    }
    case 'POST /api/config/submit': {
      const sigs = body.signatures
      const prep = typeof body.token === 'string' ? pending.get(body.token) : undefined
      if (!prep) throw new Error('prepare again')
      if (!Array.isArray(sigs) || sigs.length !== prep.unsigned.length || !sigs.every((s) => isHex(s)))
        throw new Error(`expected ${prep.unsigned.length} signatures; prepare again`)
      const vault = open(vaultAddress!)
      const txs: string[] = []
      const batch = prep.unsigned
      pending.delete(body.token as string) // one attempt per preparation
      for (const [i, unsigned] of batch.entries())
        txs.push(`${explorer}/tx/${(await vault.submit(unsigned, sigs[i])).hash}`)
      const left = await problems()
      console.log(left.length ? `configured with gaps:\n- ${left.join('\n- ')}` : 'vault configured: check-vault OK')
      return { txs, problems: left }
    }
  }
  return undefined
}

const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
  const send = (status: number, type: string, data: string) => res.writeHead(status, { 'content-type': type }).end(data)
  if (req.method === 'GET' && (req.url === '/' || req.url === '/index.html')) return send(200, 'text/html', PAGE)
  let raw = ''
  for await (const chunk of req) raw += chunk
  try {
    const out = await route(req, raw ? JSON.parse(raw) : {})
    if (out === undefined) return send(404, 'application/json', '{"error":"not found"}')
    send(200, 'application/json', JSON.stringify(out))
  } catch (e) {
    const x = e as { shortMessage?: string; message: string }
    send(400, 'application/json', JSON.stringify({ error: x.shortMessage ?? x.message }))
  }
})

const port = Number(process.env.SETUP_PORT || 4040)
server.listen(port, () => {
  console.log(`setup page on http://localhost:${port} (owner ${owner}, doorman ${doorman.address})`)
  if (process.env.SETUP_TUNNEL === '0') return // tests drive the API locally
  // Public https URL so the phone can reach this laptop: Cloudflare quick tunnel, no account needed.
  const tunnel = spawn('cloudflared', ['tunnel', '--url', `http://localhost:${port}`], {
    stdio: ['ignore', 'ignore', 'pipe'],
  })
  tunnel.stderr.on('data', (d: Buffer) => {
    const url = d.toString().match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/)?.[0]
    if (url) console.log(`\nOpen this in your PHONE WALLET's browser (MetaMask / Rainbow → Browser):\n\n  ${url}\n`)
  })
  tunnel.on('error', () => console.log('cloudflared not found: open the page via your LAN IP instead'))
  process.on('SIGINT', () => (tunnel.kill(), process.exit(0)))
})

// Plain EIP-1193 calls: no libraries in the page. The server builds every transaction and message.
const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Knock vault setup</title><style>
body{font-family:ui-sans-serif,system-ui;background:#f5f0e6;color:#1c1915;max-width:34rem;margin:0 auto;padding:1.5rem}
h1{font-family:ui-serif,Georgia,serif}button{display:block;width:100%;padding:.9rem;margin:.6rem 0;border-radius:.6rem;border:0;
background:#a3341f;color:#f5f0e6;font-size:1rem}button:disabled{opacity:.4}code{word-break:break-all;font-size:.8rem}
#log p{margin:.3rem 0}.ok{color:#1d6b2f}.err{color:#a3341f}a{color:inherit}</style></head><body>
<h1>Knock vault setup</h1><p>Owner (this wallet must be connected): <code id="owner"></code></p>
<p>Doorman (broadcaster, may only request refunds): <code id="doorman"></code></p><p>Time lock: 1 day. Network: <span id="net"></span></p>
<button id="b0" hidden>0. Get gas: bridge 0.01 ETH from Ethereum Sepolia (1 confirmation)</button><button id="b1">1. Deploy vault (1 transaction)</button><button id="b2">2. Configure roles and USDC allowlist (2 signatures)</button>
<div id="log" aria-live="polite"></div>
<script>
const $=s=>document.querySelector(s),log=(t,c='')=>{const p=document.createElement('p');p.className=c;p.innerHTML=t;$('#log').append(p)}
const api=async(p,b)=>{const r=await fetch(p,{method:b?'POST':'GET',headers:{'content-type':'application/json'},body:b&&JSON.stringify(b)});const j=await r.json();if(!r.ok)throw new Error(j.error);return j}
let info,account
async function wallet(){const eth=window.ethereum||(window.phantom&&window.phantom.ethereum);if(!eth)throw new Error('No wallet here: open this page inside your wallet app browser.')
await eth.request({method:'eth_requestAccounts'})
try{await eth.request({method:'wallet_switchEthereumChain',params:[{chainId:info.chainId}]})}catch(e){await eth.request({method:'wallet_addEthereumChain',params:[{chainId:info.chainId,chainName:info.chainName,nativeCurrency:{name:'Ether',symbol:'ETH',decimals:18},rpcUrls:[info.rpc],blockExplorerUrls:[info.explorer]}]})}
// Ask again AFTER the switch: newer wallets permit accounts per network, and "from" must be an address they gave us.
;[account]=await eth.request({method:'eth_requestAccounts'})
if(!account||account.toLowerCase()!==info.owner.toLowerCase())throw new Error('Connected '+account+' but the owner is '+info.owner+': switch to that account in your wallet')
return eth}
async function refresh(){info=await api('/api/info');$('#owner').textContent=info.owner;$('#doorman').textContent=info.doorman;$('#net').textContent=info.chainName
$('#b0').hidden=!info.needsGas;$('#b1').disabled=!!info.vault||info.needsGas;$('#b2').disabled=!info.vault||(info.problems&&!info.problems.length)
if(info.vault)log('Vault: <a href="'+info.explorer+'/address/'+info.vault+'">'+info.vault+'</a>','ok')
if(info.problems&&!info.problems.length)log('Configured. All checks pass. You can close this page.','ok')}
async function run(fn,btn){btn.disabled=true;try{await fn()}catch(e){log(e.message,'err')}finally{await refresh().catch(()=>{})}}
$('#b0').onclick=()=>run(async()=>{const eth=window.ethereum||(window.phantom&&window.phantom.ethereum);if(!eth)throw new Error('No wallet here: open this page inside your wallet app browser.')
await eth.request({method:'eth_requestAccounts'});await eth.request({method:'wallet_switchEthereumChain',params:[{chainId:info.l1.chainId}]})
;[account]=await eth.request({method:'eth_requestAccounts'})
if(!account||account.toLowerCase()!==info.owner.toLowerCase())throw new Error('Connected '+account+' but the owner is '+info.owner+': switch to that account in your wallet')
log('Confirm sending 0.01 ETH to the Base bridge in your wallet…')
const hash=await eth.request({method:'eth_sendTransaction',params:[{from:account,to:info.l1.bridge,value:'0x2386f26fc10000'}]})
log('Bridging: <a href="'+info.l1.explorer+'/tx/'+hash+'">'+hash.slice(0,12)+'…</a>. Arrives on Base Sepolia in 2-5 minutes; this page updates by itself.')
for(let i=0;i<60;i++){await new Promise(r=>setTimeout(r,10000));const x=await api('/api/info');if(!x.needsGas){log('Gas arrived on Base Sepolia. Tap 1. Deploy vault.','ok');return}}
log('Still waiting for the bridge. Reload this page in a few minutes.')},$('#b0'))
$('#b1').onclick=()=>run(async()=>{const eth=await wallet();const tx=await api('/api/mint',{});log('Confirm the deploy in your wallet…')
const hash=await eth.request({method:'eth_sendTransaction',params:[{...tx,from:account}]});log('Sent <a href="'+info.explorer+'/tx/'+hash+'">'+hash.slice(0,12)+'…</a>, waiting…')
const r=await api('/api/minted',{hash});log('Vault deployed: '+r.vault,'ok')},$('#b1'))
$('#b2').onclick=()=>run(async()=>{const eth=await wallet();log('Preparing (reads your nonce now; signatures expire in 5 minutes)…');const {token,typedData}=await api('/api/config/prepare',{})
if(!typedData.length){log('Nothing to configure.','ok');return}const signatures=[]
for(const [i,td] of typedData.entries()){log('Sign '+(i+1)+' of '+typedData.length+' in your wallet…');signatures.push(await eth.request({method:'eth_signTypedData_v4',params:[account,td]}))}
log('Submitting with the doorman…');const r=await api('/api/config/submit',{token,signatures});r.txs.forEach(t=>log('<a href="'+t+'">'+t.slice(-66,-54)+'…</a>'))
log(r.problems.length?'Gaps left: '+r.problems.join('; '):'Configured. All checks pass.',r.problems.length?'err':'ok')},$('#b2'))
refresh().catch(e=>log(e.message,'err'))
</script></body></html>`
