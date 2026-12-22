const assert = require('node:assert/strict')
const http = require('node:http')
const test = require('node:test')
const { listAddresses, startServer } = require('../electron/server.cjs')
const { Share } = require('../electron/share.cjs')

const ipv4 = (address, internal = false) => [{ family: 'IPv4', address, internal }]

test('토큰이 맞는 경로에만 응답한다', async (t) => {
  const visits = []
  const server = await startServer({
    port: 0, routes: { '': (_req, res, ip) => { visits.push(ip); res.end('ok') } },
  })
  t.after(() => server.close())
  const get = (url) => fetch(`http://127.0.0.1:${server.port}${url}`).then((res) => res.status)
  assert.equal(await get(server.path), 200)
  for (const url of ['/', '/wrong', `${server.path}/etc`, `${server.path}/toString`, `${server.path}toString`]) {
    assert.equal(await get(url), 404, url)
  }
  assert.deepEqual(visits, ['127.0.0.1'])
})

test('포트가 사용 중이면 다른 포트로 연다', async (t) => {
  const busy = http.createServer()
  await new Promise((resolve) => busy.listen(0, '0.0.0.0', resolve))
  t.after(() => busy.close())
  const { port } = busy.address()
  const server = await startServer({ port, routes: {} })
  t.after(() => server.close())
  assert.notEqual(server.port, port)
})

test('앱에는 파일을 주고, 받았다고 알리면 닫는다', async (t) => {
  const states = []
  const share = new Share({ port: 0, onStatus: (state) => states.push(state) })
  t.after(() => share.stop())
  await share.start('암호화된 내용')
  const { port, path } = await share.server
  const url = `http://127.0.0.1:${port}${path}`
  assert.match(await (await fetch(url)).text(), /앱으로 찍으세요/)
  assert.deepEqual(states, [])
  assert.equal(await (await fetch(url, { headers: { 'X-WorkNotes': '1' } })).text(), '암호화된 내용')
  assert.equal((await fetch(`${url}/done`)).status, 204)
  assert.deepEqual(states, ['sending', 'done'])
  await assert.rejects(fetch(url))
})

test('내부망 주소만 고르고 가상 어댑터는 뒤로 보낸다', () => {
  const result = listAddresses({
    lo: ipv4('127.0.0.1', true),
    'vEthernet (WSL)': ipv4('172.20.0.1'),
    'Wi-Fi': ipv4('192.168.0.10'),
    공인망: ipv4('8.8.8.8'),
  })
  assert.deepEqual(result.map((item) => item.address), ['192.168.0.10', '172.20.0.1'])
})
