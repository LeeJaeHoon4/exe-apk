const assert = require('node:assert/strict')
const http = require('node:http')
const test = require('node:test')
const { listAddresses, startServer } = require('../electron/server.cjs')

const ipv4 = (address, internal = false) => [{ family: 'IPv4', address, internal }]

test('토큰이 맞는 주소로 접속하면 PC에 알린다', async (t) => {
  const phones = []
  const server = await startServer({ port: 0, onPhone: (ip) => phones.push(ip) })
  t.after(() => server.close())
  const res = await fetch(`http://127.0.0.1:${server.port}/${server.token}`)
  assert.equal(res.status, 200)
  assert.match(await res.text(), /연결 성공/)
  assert.deepEqual(phones, ['127.0.0.1'])
})

test('토큰이 틀리면 404이고 연결로 세지 않는다', async (t) => {
  const phones = []
  const server = await startServer({ port: 0, onPhone: (ip) => phones.push(ip) })
  t.after(() => server.close())
  assert.equal((await fetch(`http://127.0.0.1:${server.port}/wrong`)).status, 404)
  assert.equal(phones.length, 0)
})

test('포트가 사용 중이면 다른 포트로 연다', async (t) => {
  const busy = http.createServer()
  await new Promise((resolve) => busy.listen(0, '0.0.0.0', resolve))
  t.after(() => busy.close())
  const { port } = busy.address()
  const server = await startServer({ port, onPhone() {} })
  t.after(() => server.close())
  assert.notEqual(server.port, port)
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
