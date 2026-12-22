import assert from 'node:assert/strict'
import test from 'node:test'
import { isSyncAddress } from '../src/address.js'

const token = 'a'.repeat(32)

test('PC 앱의 보내기 주소를 허용한다', () => {
  for (const ip of ['192.168.0.10', '10.1.2.3', '172.20.0.1']) {
    assert.equal(isSyncAddress(`http://${ip}:47800/sync/${token}`), true)
  }
})

test('외부 주소나 다른 QR은 거부한다', () => {
  for (const text of [`http://8.8.8.8:47800/sync/${token}`, 'https://example.com', `http://172.32.0.1:47800/sync/${token}`,
    `http://192.168.0.10.example.com:80/sync/${token}`, `http://192.168.0.10:47800/${token}`, `http://192.168.0.10:47800/sync/${token}/x`]) {
    assert.equal(isSyncAddress(text), false, text)
  }
})
