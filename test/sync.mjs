// PC 앱과 폰 앱을 함께 띄워 메모 전달을 확인한다.
// node test/sync.mjs          폰 앱을 크롬에서 실행
// node test/sync.mjs android  에뮬레이터에 설치된 앱을 사용
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import http from 'node:http'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { _android as android, _electron as electron, chromium } from 'playwright-core'

const useAndroid = process.argv[2] === 'android'
const PACKAGE = 'com.leejaehoon4.worknotes'
const PASSWORD = '테스트-비밀번호-1'
const root = path.resolve(import.meta.dirname, '..')
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'worknotes-sync-'))
const cleanups = []
const shot = async (page, name) => {
  if (process.env.SHOTS) await page.screenshot({ path: path.join(process.env.SHOTS, `${name}.png`) }).catch(() => {})
}
const step = (text) => console.log(`- ${text}`)

async function startPc() {
  const app = await electron.launch({
    executablePath: createRequire(import.meta.url)('electron'),
    args: [root, `--user-data-dir=${dir}`, '--no-sandbox'],
  })
  cleanups.push(() => app.close())
  // 에뮬레이터에서는 10.0.2.2가 PC를 가리킨다.
  await app.evaluate((_electron, address) => {
    process.getBuiltinModule('os').networkInterfaces = () => ({ 'Wi-Fi': [{ family: 'IPv4', address, internal: false }] })
  }, useAndroid ? '10.0.2.2' : '192.168.0.10')
  const page = await app.firstWindow()
  await page.waitForSelector('#setup:visible')
  await page.fill('#setup [name=password]', PASSWORD)
  await page.fill('#setup [name=confirm]', PASSWORD)
  await page.click('#setup button')
  await page.waitForSelector('#main:visible')
  return page
}

async function addNote(pc, title, category, body) {
  await pc.click('#new')
  await pc.fill('#editor [name=title]', title)
  await pc.fill('#editor [name=category]', category)
  await pc.fill('#editor [name=body]', body)
  await pc.click('#editor .primary')
  await pc.waitForSelector('#viewer:visible')
}

async function startPhone() {
  if (useAndroid) {
    const [device] = await android.devices()
    cleanups.push(() => device.close())
    device.setDefaultTimeout(60_000)
    await device.shell(`pm clear ${PACKAGE}`)
    await device.shell(`pm grant ${PACKAGE} android.permission.CAMERA`)
    await device.shell(`am start -n ${PACKAGE}/.MainActivity`)
    return (await device.webView({ pkg: PACKAGE })).page()
  }
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' }
  const server = http.createServer(async (req, res) => {
    const name = req.url === '/' ? 'index.html' : path.basename(req.url)
    const data = await fs.readFile(path.join(root, 'mobile/www', name)).catch(() => null)
    res.writeHead(data ? 200 : 404, { 'Content-Type': types[path.extname(name)] ?? 'text/plain' }).end(data)
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  cleanups.push(() => server.close())
  const browser = await chromium.launch({
    executablePath: process.env.CHROME ?? '/usr/bin/google-chrome',
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--disable-web-security'],
  })
  cleanups.push(() => browser.close())
  const page = await browser.newPage({ viewport: { width: 390, height: 760 } })
  // 가짜 와이파이 주소로 온 요청을 이 컴퓨터의 PC 앱으로 넘긴다.
  await page.route('http://192.168.0.10:*/**', async (route) => {
    const url = route.request().url().replace('192.168.0.10', '127.0.0.1')
    const res = await fetch(url, { headers: { 'X-WorkNotes': route.request().headers()['x-worknotes'] ?? '' } })
    await route.fulfill({
      status: res.status, body: await res.text(),
      headers: { 'access-control-allow-origin': '*', 'content-type': 'text/plain; charset=utf-8' },
    })
  })
  await page.goto(`http://127.0.0.1:${server.address().port}/`)
  return page
}

// 카메라 화면 대신 PC 화면의 QR 그림을 보여준다.
async function scanQr(pc, phone) {
  await pc.click('#open-share')
  await pc.waitForSelector('#share-qr:visible')
  const qr = await pc.getAttribute('#share-qr img', 'src')
  await phone.evaluate(async (src) => {
    const image = new Image()
    image.src = src
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 480
    const context = canvas.getContext('2d')
    clearInterval(window.fakeCamera)
    window.fakeCamera = setInterval(() => {
      context.fillStyle = '#fff'
      context.fillRect(0, 0, 480, 480)
      context.drawImage(image, 20, 20)
    }, 50)
    navigator.mediaDevices.getUserMedia = async () => canvas.captureStream(20)
  }, qr)
  await phone.evaluate(() => {
    if (document.getElementById('import').hidden) document.getElementById('open-import').click()
    else document.getElementById('rescan').click()
  })
}

async function unlockPhone(phone, password) {
  await phone.fill('#password', password)
  await phone.click('#unlock-submit')
}
const titles = (phone) => phone.locator('#items button').allTextContents()

try {
  const pc = await startPc()
  await addNote(pc, '운영 배포 순서', '서버', '(예시)\n1. 배포 요청 승인 확인\n2. 백업 확인 😀')
  await addNote(pc, '자주 쓰는 쿼리', 'DB', '(예시) SELECT 1')
  const oldFile = path.join(dir, 'old.wnotes')
  await fs.copyFile(path.join(dir, 'vault/notes.wnotes'), oldFile)

  const phone = await startPhone()
  phone.setDefaultTimeout(60_000)
  phone.on('pageerror', (error) => { console.error('폰 화면 오류:', error); process.exitCode = 1 })
  await phone.waitForSelector('#import:visible')
  await shot(phone, 'phone-import')
  step('폰 첫 실행')

  await scanQr(pc, phone)
  await phone.waitForSelector('#unlock:visible')
  await pc.waitForFunction(() => document.getElementById('share-status').textContent === '폰으로 보냈어요')
  await shot(pc, 'pc-share-done')
  step('QR로 받기, PC에 완료 표시')

  await unlockPhone(phone, '틀린-비밀번호')
  await phone.waitForFunction(() => document.getElementById('unlock-error').textContent.includes('맞지 않아요'))
  await shot(phone, 'phone-unlock')
  const started = Date.now()
  await unlockPhone(phone, PASSWORD)
  await phone.waitForSelector('#list:visible')
  assert.deepEqual(await titles(phone), ['운영 배포 순서', '자주 쓰는 쿼리'])
  await shot(phone, 'phone-list')
  step(`비밀번호로 열기 (${Date.now() - started}ms)`)

  await phone.fill('#search', '백업')
  assert.deepEqual(await titles(phone), ['운영 배포 순서'])
  await phone.click('#items button')
  await phone.waitForSelector('#note:visible')
  assert.match(await phone.textContent('#note-body'), /백업 확인 😀/)
  await shot(phone, 'phone-note')
  await phone.click('#copy')
  await phone.waitForFunction(() => document.getElementById('toast').textContent === '복사했어요')
  await phone.click('#note-back')
  await phone.fill('#search', '')
  step('검색, 보기, 복사')

  await pc.click('#close-share')
  await addNote(pc, '새로 추가한 메모', '업무 절차', '(예시)')
  await scanQr(pc, phone)
  await phone.waitForFunction(() => document.querySelectorAll('#items button').length === 3)
  await phone.waitForSelector('#list:visible')
  step('열린 상태에서 다시 받으면 비밀번호 없이 갱신')

  if (!useAndroid) {
    await phone.click('#open-import')
    await phone.setInputFiles('#file', oldFile)
    await phone.waitForSelector('#dialog[open]')
    await phone.click('#dialog button[value=no]')
    await phone.waitForFunction(() => document.getElementById('import-status').textContent === '기존 메모를 그대로 뒀어요')
    await phone.setInputFiles('#file', path.join(root, 'package.json'))
    await phone.waitForFunction(() => document.getElementById('import-status').textContent === '업무 메모 파일이 아니에요')
    await phone.click('#import-back')
    assert.equal((await titles(phone)).length, 3)
    step('오래된 파일과 다른 파일 거르기')
  }

  await phone.evaluate(() => { const now = Date.now; Date.now = () => now() + 6 * 60 * 1000 })
  await phone.waitForSelector('#unlock:visible')
  assert.equal((await phone.content()).includes('운영 배포'), false)
  step('5분 뒤 자동 잠금')

  await phone.reload()
  await phone.waitForSelector('#unlock:visible')
  await unlockPhone(phone, PASSWORD)
  await phone.waitForSelector('#list:visible')
  assert.equal((await titles(phone)).length, 3)
  step('다시 켜도 메모 유지')
  console.log('동기화 확인 완료')
} catch (error) {
  console.error(error)
  process.exitCode = 1
} finally {
  for (const cleanup of cleanups.reverse()) await Promise.resolve(cleanup()).catch(() => {})
  await fs.rm(dir, { recursive: true, force: true }).catch(() => {})
  process.exit()
}
