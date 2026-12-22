const http = require('node:http')
const os = require('node:os')
const { randomBytes } = require('node:crypto')

const PORT = 47800

const PHONE_PAGE = `<!doctype html>
<html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>연결 성공</title>
<style>body{margin:0;min-height:100vh;display:grid;place-content:center;text-align:center;padding:24px;
font:18px/1.6 system-ui,sans-serif;word-break:keep-all;background:#f5f7fa;color:#1a2430}
b{display:block;font-size:28px;color:#1d7a4c}</style></head>
<body><b>✓ 연결 성공</b>PC와 폰이 같은 와이파이에서 통신돼요.<br>PC 화면도 확인해 보세요.</body></html>`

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

// 폰이 접속하는 점검용 서버. 임의의 토큰이 든 주소에만 응답하고, 메모 데이터는 다루지 않는다.
async function startServer({ onPhone, port = PORT }) {
  const token = randomBytes(16).toString('hex')
  const server = http.createServer((req, res) => {
    if (req.method !== 'GET' || req.url !== `/${token}`) {
      res.writeHead(404).end()
      return
    }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(PHONE_PAGE)
    onPhone((req.socket.remoteAddress ?? '').replace('::ffff:', ''))
  })

  let actualPort
  try {
    actualPort = await listen(server, port)
  } catch (error) {
    if (error.code !== 'EADDRINUSE') throw error
    actualPort = await listen(server, 0)
  }
  return { port: actualPort, token, close() {
    server.close()
    server.closeAllConnections()
  } }
}

module.exports = { listAddresses, startServer }
