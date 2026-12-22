const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const test = require('node:test')
const { Vault } = require('../electron/vault.cjs')

const PASSWORD = '테스트-password-1'
const note = { title: '운영 배포', category: '서버', body: '비밀 내용 ABC' }

async function makeVault(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'worknotes-'))
  t.after(() => fs.rm(dir, { recursive: true, force: true }))
  return new Vault(dir)
}

test('저장한 메모를 잠갔다가 같은 비밀번호로 연다', async (t) => {
  const vault = await makeVault(t)
  assert.equal(await vault.status(), 'new')
  await vault.create(PASSWORD)
  await vault.saveNote(note)
  vault.lock()
  assert.equal(await vault.status(), 'locked')
  const { notes } = await vault.unlock(PASSWORD.normalize('NFD'))
  assert.equal(notes[0].body, note.body)
})

test('파일에 메모 내용이 그대로 남지 않는다', async (t) => {
  const vault = await makeVault(t)
  await vault.create(PASSWORD)
  await vault.saveNote(note)
  const text = await fs.readFile(vault.file, 'utf8')
  for (const word of ['운영', '서버', 'ABC', 'title']) assert.equal(text.includes(word), false, word)
})

test('틀린 비밀번호, 바뀐 파일, 깨진 파일은 열리지 않는다', async (t) => {
  const vault = await makeVault(t)
  await vault.create(PASSWORD)
  vault.lock()
  await assert.rejects(vault.unlock('wrong-password'), { code: 'WRONG_PASSWORD' })
  const file = JSON.parse(await fs.readFile(vault.file, 'utf8'))
  const data = Buffer.from(file.data, 'base64')
  data[0] ^= 1
  await fs.writeFile(vault.file, JSON.stringify({ ...file, data: data.toString('base64') }))
  await assert.rejects(vault.unlock(PASSWORD), { code: 'WRONG_PASSWORD' })
  await fs.writeFile(vault.file, '{"format":')
  await assert.rejects(vault.unlock(PASSWORD), { code: 'DAMAGED' })
})

test('백업은 최근 5개만 남고 직전 내용으로 열린다', async (t) => {
  const vault = await makeVault(t)
  await vault.create(PASSWORD)
  for (let i = 1; i <= 8; i += 1) await vault.saveNote({ ...note, title: `메모 ${i}` })
  const backups = await vault.listBackups()
  assert.equal(backups.length, 5)
  await fs.copyFile(path.join(vault.backupDir, backups.at(-1)), vault.file)
  assert.equal((await vault.unlock(PASSWORD)).notes.length, 7)
})

test('메모 파일이 사라지고 백업만 있으면 새로 만들지 않는다', async (t) => {
  const vault = await makeVault(t)
  await vault.create(PASSWORD)
  await vault.saveNote(note)
  await fs.rm(vault.file)
  assert.equal(await vault.status(), 'missing')
  await assert.rejects(vault.create(PASSWORD), { code: 'EXISTS' })
})

test('동시에 저장해도 모두 남고, 수정과 삭제가 된다', async (t) => {
  const vault = await makeVault(t)
  await vault.create(PASSWORD)
  const saved = await Promise.all([1, 2, 3].map((i) => vault.saveNote({ ...note, title: `메모 ${i}` })))
  await vault.saveNote({ ...saved[0], title: '바뀐 제목', category: ' ' })
  await vault.deleteNote(saved[1].id)
  const { notes } = await vault.unlock(PASSWORD)
  assert.deepEqual(notes.map((item) => item.title), ['바뀐 제목', '메모 3'])
  assert.equal(notes[0].category, '기타')
})

test('저장에 실패하면 메모리의 내용도 바꾸지 않는다', async (t) => {
  const vault = await makeVault(t)
  await vault.create(PASSWORD)
  vault.write = async () => { throw new Error('disk full') }
  await assert.rejects(vault.saveNote(note), /disk full/)
  assert.equal(vault.session.data.notes.length, 0)
})

test('작성 중이던 내용을 보관하고, 저장하면 지운다', async (t) => {
  const vault = await makeVault(t)
  await vault.create(PASSWORD)
  await vault.saveDraft({ id: null, title: '', category: '', body: '쓰던 내용' })
  assert.equal((await vault.unlock(PASSWORD)).draft.body, '쓰던 내용')
  await vault.saveNote(note)
  assert.equal((await vault.unlock(PASSWORD)).draft, null)
})

test('제목이 없거나 잠겨 있으면 저장하지 않는다', async (t) => {
  const vault = await makeVault(t)
  await assert.rejects(vault.create('짧음'), { code: 'INVALID' })
  await vault.create(PASSWORD)
  await assert.rejects(vault.saveNote({ ...note, title: '  ' }), { code: 'INVALID' })
  vault.lock()
  await assert.rejects(vault.saveNote(note), { code: 'LOCKED' })
})
