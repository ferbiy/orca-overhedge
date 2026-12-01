// Inside the throwaway container only. Calls one runtime RPC; never prints the auth token.
// usage: rpc.js <method> '<json params>'
const fs = require('fs'), net = require('net'), path = require('path')
const meta = JSON.parse(fs.readFileSync(path.join(process.env.HOME, '.config/orca/orca-runtime.json'), 'utf8'))
const ep = (meta.transports || []).find((t) => t.kind === 'unix')?.endpoint
const [method, raw] = process.argv.slice(2)
const s = net.connect(ep); let buf = ''
s.on('data', (d) => { buf += d; let k; while ((k = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, k); buf = buf.slice(k + 1)
  if (line.includes('_keepalive')) continue
  const r = JSON.parse(line); delete r._meta; console.log(JSON.stringify(r, null, 1)); s.end() } })
s.on('error', (e) => console.log(`socket error ${e.message}`))
s.write(JSON.stringify({ id: 'live-check', authToken: meta.authToken, method, params: JSON.parse(raw || '{}') }) + '\n')
