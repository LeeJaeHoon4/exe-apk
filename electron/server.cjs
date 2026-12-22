const http = require('node:http')
const os = require('node:os')
const { randomBytes } = require('node:crypto')
const QRCode = require('qrcode')

const PORT = 47800

function isPrivate(ip) {
  return /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(ip)
}

// VPN이나 가상 머신 어댑터가 섞일 수 있어서, 흔한 가상 어댑터는 뒤로 보낸다.
function listAddresses(interfaces = os.networkInterfaces()) {
  const virtual = /vethernet|virtual|vmware|vbox|wsl|docker|vpn|hyper-v|tap|tun/i
  return Object.entries(interfaces)
    .flatMap(([name, list]) => (list ?? []).map((item) => ({ name, ...item })))
    .filter((item) => item.family === 'IPv4' && !item.internal && isPrivate(item.address))
    .sort((a, b) => Number(virtual.test(a.name)) - Number(virtual.test(b.name)))
    .map(({ name, address }) => ({ name, address }))
}

function listen(server, port) {
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, '0.0.0.0', () => {
      server.off('error', reject)
      resolve(server.address().port)
    })
  })
}

function page(title, text) {
  return `<!doctype html>
<html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>body{margin:0;min-height:100vh;display:grid;place-content:center;text-align:center;padding:24px;
font:18px/1.6 system-ui,sans-serif;word-break:keep-all;background:#f5f7fa;color:#1a2430}
b{display:block;font-size:26px;color:#1f3a5f}</style></head>
<body><b>${title}</b>${text}</body></html>`
}

// 임의의 토큰이 든 주소에만 응답하는 서버. 주소는 /<prefix>/<token> 형태다.
// routes의 키는 토큰 뒤의 경로이고, 값은 (req, res, ip)를 받는 함수다.
async function startServer({ prefix = '', routes, port = PORT }) {
  const token = randomBytes(16).toString('hex')
  const base = `${prefix}/${token}`
  const server = http.createServer((req, res) => {
    const known = req.method === 'GET' && req.url.startsWith(base)
    const route = known && Object.hasOwn(routes, req.url.slice(base.length)) && routes[req.url.slice(base.length)]
    res.setHeader('Cache-Control', 'no-store')
    if (!route) return res.writeHead(404).end()
    route(req, res, (req.socket.remoteAddress ?? '').replace('::ffff:', ''))
  })

  let actualPort
  try {
    actualPort = await listen(server, port)
  } catch (error) {
    if (error.code !== 'EADDRINUSE') throw error
    actualPort = await listen(server, 0)
  }
  return {
    port: actualPort,
    path: base,
    close() {
      server.close()
      server.closeAllConnections()
    },
  }
}

// 폰이 접속할 수 있는 주소마다 QR을 만든다.
function makeTargets(server) {
  return Promise.all(
    listAddresses().map(async ({ name, address }) => {
      const url = `http://${address}:${server.port}${server.path}`
      return { name, address, url, qr: await QRCode.toDataURL(url, { width: 440, margin: 2 }) }
    }),
  )
}

module.exports = { listAddresses, makeTargets, page, startServer }
