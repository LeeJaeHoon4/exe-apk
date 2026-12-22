// 앱을 실제로 띄워 전체 흐름을 확인한다. 사용법: node test/e2e.mjs [실행 파일 경로]
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { _electron as electron } from 'playwright-core'

const target = process.argv[2]
const shots = process.env.SHOTS
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'worknotes-e2e-'))
const root = path.resolve(import.meta.dirname, '..')
const PASSWORD = '테스트-비밀번호-1'

async function launch() {
  const args = [`--user-data-dir=${dir}`]
  if (process.platform === 'linux') args.push('--no-sandbox')
  const app = await electron.launch({
    executablePath: target ? path.resolve(target) : createRequire(import.meta.url)('electron'),
    args: target ? args : [root, ...args],
  })
  const page = await app.firstWindow()
  page.setDefaultTimeout(20_000)
  page.on('pageerror', (error) => { console.error('화면 오류:', error); process.exitCode = 1 })
  return { app, page }
}
const shot = async (page, name) => { if (shots) await page.screenshot({ path: path.join(shots, `${name}.png`) }) }

async function addNote(page, title, category, body) {
  await page.click('#new')
  await page.fill('#editor [name=title]', title)
  await page.fill('#editor [name=category]', category)
  await page.fill('#editor [name=body]', body)
  await page.click('#editor .primary')
  await page.waitForSelector('#viewer:visible')
}

let { app, page } = await launch()

// 처음 설정
await page.waitForSelector('#setup:visible')
await page.fill('#setup [name=password]', PASSWORD)
await page.fill('#setup [name=confirm]', '다른 비밀번호예요')
await page.click('#setup button')
assert.equal(await page.textContent('#setup .error'), '두 비밀번호가 달라요')
await shot(page, 'setup')
await page.fill('#setup [name=confirm]', PASSWORD)
await page.click('#setup button')
await page.waitForSelector('#main:visible')

// 작성과 검색
await addNote(page, '운영 배포 순서', '서버', '(예시)\n1. 배포 요청 승인 확인\n2. 백업 확인\n3. <b>빌드</b> 후 배포')
await addNote(page, '자주 쓰는 쿼리', 'DB', '(예시) SELECT 1')
await addNote(page, '배포 전 백업', 'DB', '(예시) 백업 절차')
await page.fill('#search', '배포')
assert.deepEqual(await page.locator('#list button').allTextContents(), ['운영 배포 순서', '배포 전 백업'])
await page.click('#list button >> nth=0')
assert.match(await page.textContent('#view-body'), /<b>빌드<\/b>/)
assert.ok((await page.locator('#view-body mark').count()) >= 2)
await shot(page, 'main')

// 복사
await page.click('#copy')
await page.waitForFunction(() => document.getElementById('toast').textContent === '복사했어요')
assert.match((await app.evaluate(({ clipboard }) => clipboard.readText())).replace(/\r\n/g, '\n'), /^\(예시\)\n1\. 배포/)

// 수정하다가 취소
await page.click('#edit')
await page.fill('#editor [name=title]', '바뀐 제목')
await shot(page, 'editor')
await page.click('#cancel')
await page.click('#dialog-no')
assert.equal(await page.isVisible('#editor'), true)
await page.click('#cancel')
await page.click('#dialog-yes')
assert.equal(await page.textContent('#view-title'), '운영 배포 순서')

// 삭제
await page.fill('#search', '')
await page.click('text=자주 쓰는 쿼리')
await page.click('#delete')
await page.click('#dialog-yes')
await page.waitForSelector('#empty:visible')
assert.equal(await page.locator('#list button').count(), 2)

// 상태 점검: 화면이 열려 있을 때만 접속을 받는다
await page.click('#open-health')
await page.waitForSelector('#check-storage.ok')
await page.waitForSelector('#check-network.ok, #check-network.fail')
await shot(page, 'health')
const status = () => fetch('http://127.0.0.1:47800/').then((res) => res.status, () => null)
assert.equal(await status(), 404)
await page.click('#close-health')
await page.waitForTimeout(500)
assert.equal(await status(), null)

// 쓰지 않으면 잠기고, 작성 중이던 내용은 남는다
await page.click('#new')
await page.fill('#editor [name=body]', '작성 중이던 내용')
await page.evaluate(() => { const now = Date.now; Date.now = () => now() + 6 * 60 * 1000 })
await page.waitForSelector('#unlock:visible')
assert.equal((await page.content()).includes('운영 배포'), false)
await shot(page, 'unlock')
await page.fill('#unlock [name=password]', '틀린 비밀번호')
await page.click('#unlock button')
await page.waitForFunction(() => document.querySelector('#unlock .error').textContent.includes('맞지 않아요'))
await page.fill('#unlock [name=password]', PASSWORD)
await page.click('#unlock button')
await page.waitForSelector('#editor:visible')
assert.equal(await page.inputValue('#editor [name=body]'), '작성 중이던 내용')
await page.fill('#editor [name=title]', '새로 쓴 메모')
await page.keyboard.press('Control+s')
await page.waitForSelector('#viewer:visible')
await app.close()

// 다시 켜도 남아 있고, 파일에는 내용이 보이지 않는다
const file = await fs.readFile(path.join(dir, 'vault', 'notes.wnotes'), 'utf8')
assert.equal(/운영|배포|서버/.test(file), false)
;({ app, page } = await launch())
await page.waitForSelector('#unlock:visible')
await page.fill('#unlock [name=password]', PASSWORD)
await page.keyboard.press('Enter')
await page.waitForSelector('#main:visible')
assert.equal(await page.locator('#list button').count(), 3)
await app.close()

await fs.rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 }).catch(() => {})
console.log('전체 흐름 확인 완료')
